"""Blind screening: remove identity details before any model sees the resume.

Two layers, applied line by line so headings and page numbers survive:
1. maskflow (as taught in Module 7), limited to emails and phone numbers. Its person-name
   detection is NOT used: on resumes it masks tech words ("Kafka", "AWS", "B.Tech") as names,
   which would destroy the evidence we score on. Names are handled by rule 2 instead.
2. Our own rules for details that can bias a screen: the candidate's name anywhere in the
   text, gender words, age, marital status, college names and profile links.

The GitHub username is extracted *before* redaction so the enrichment agent can use it.
"""

import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from app.core.logging import log
from app.rag.parse import Line

NAME_TOKEN = "<CANDIDATE>"

_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "<EMAIL>"),
    (
        re.compile(
            r"(?:\+\d{1,3}[\s-]?)?\b(?:\d{5}[\s-]?\d{5}|\d{3}[\s.-]\d{3}[\s.-]\d{4})\b"
            r"|\(\d{3}\)\s?\d{3}[\s.-]\d{4}"
        ),
        "<PHONE>",
    ),
    (
        re.compile(
            r"https?://\S+|www\.\S+"
            r"|\b(?:github|gitlab|linkedin|twitter|x|medium|behance|dribbble)\.com/\S*",
            re.IGNORECASE,
        ),
        "<LINK>",
    ),
    (
        re.compile(r"\b(?:male|female|man|woman|he/him|she/her|they/them)\b", re.IGNORECASE),
        "<REDACTED>",
    ),
    (re.compile(r"\b(?:Mr|Mrs|Ms)\.\s"), ""),
    (re.compile(r"\b\d{2}\s*(?:years?|yrs?)\s*old\b", re.IGNORECASE), "<AGE>"),
    (re.compile(r"\b(?:age|dob|date of birth)\s*:\s*[^\n,|]{1,20}", re.IGNORECASE), "<AGE>"),
    (re.compile(r"\b(?:marital status\s*:\s*\w+|married|unmarried)\b", re.IGNORECASE), ""),
    (
        re.compile(
            r"\b(?:IIT|NIT|IIIT|BITS)(?:[ ,-]+[A-Z][a-z]+){0,2}"
            r"|\b(?:University|Institute|College) of (?:[A-Z][\w&]*\s?){1,4}"
            r"|\b(?:[A-Z][\w.&'-]*\s){1,6}(?:University|College|Institute)\b"
        ),
        "<INSTITUTION>",
    ),
]

# A line that is only a document title or a section heading is never a name.
_NOT_NAMES_TEXT = """
curriculum vitae resume resumé résumé cv biodata profile summary objective about overview
experience education skills projects certifications achievements awards languages interests
contact personal details information references career professional work history employment
engineer engineering developer development programmer manager management lead leader head
director officer president founder consultant consulting analyst analytics architect
architecture designer design scientist science researcher research specialist administrator
coordinator associate assistant executive intern trainee student graduate fresher senior junior
principal staff chief technical technology software hardware data machine learning artificial
intelligence ai ml backend frontend front back end full stack fullstack web mobile android ios
cloud devops sre platform security network systems system database product project program
business marketing sales finance financial accounting operations support service services
quality assurance qa test testing automation computer digital solutions university college
institute school bachelor master india usa uk
"""
_NOT_NAMES = frozenset(_NOT_NAMES_TEXT.split())
_PARTICLES_TEXT = "al bin binti da das de del della den der di dos du el ibn la le van von"
_PARTICLES = frozenset(_PARTICLES_TEXT.split())
_NAME_LABEL = re.compile(r"^(?:full\s+|candidate\s+)?name\s*[:\-\u2013]\s*", re.IGNORECASE)
_SEPARATOR = re.compile(r"\s*[|•·,;/\t]\s*|\s+[-\u2013\u2014]\s+")
# A name word: letters of any alphabet, with ' . and - inside ("O'Brien", "J.", "Jean-Luc").
_NAME_WORD = re.compile(r"^[^\W\d_](?:[^\W\d_]|['\u2019.\-](?=[^\W\d_]|$))*$")
NAME_LINES = 12  # how far down the page a name may be

GITHUB_RE = re.compile(r"github\.com/([A-Za-z0-9-]{1,39})(?![\w-])", re.IGNORECASE)


@dataclass(frozen=True)
class RedactedResume:
    lines: list[Line]
    candidate_name: str | None
    github_username: str | None

    @property
    def text(self) -> str:
        return "\n".join(line.text for line in self.lines)


def _plain(text: str) -> str:
    """Lower case without accents, to compare "José" with the "jose" in an email address."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).lower()


def _looks_like_name(text: str) -> bool:
    words = text.split()
    if not 2 <= len(words) <= 5 or len(text) > 60:
        return False
    if not all(_NAME_WORD.match(w) for w in words):
        return False
    # Every word is capitalised, apart from particles such as "de" and "van".
    if not all(w[0].isupper() or w.lower() in _PARTICLES for w in words):
        return False
    if sum(len(w.strip(".")) > 1 for w in words) == 0:
        return False  # only initials
    return not any(_plain(w) in _NOT_NAMES for w in words)


def _handles(lines: list[str]) -> str:
    """What the person calls themselves in their email address and profile links."""
    text = "\n".join(lines)
    found = re.findall(r"([\w.+-]+)@[\w-]+\.", text)
    found += re.findall(r"(?:github|gitlab|linkedin|twitter|x)\.com/(?:in/)?([\w-]+)", text, re.I)
    return " ".join(_plain(h) for h in found)


def guess_name(lines: list[str]) -> str | None:
    """The candidate's name: usually the first line, but not always.

    "Curriculum Vitae" or a job title may come first, and the name may share its line with other
    details. A name whose words also appear in the person's email address or profile link wins,
    wherever it stands near the top; otherwise the first line that reads like a name is taken.
    """
    handles = _handles(lines)
    first: str | None = None
    for line in lines[:NAME_LINES]:
        labelled = _NAME_LABEL.match(line)
        for part in _SEPARATOR.split(_NAME_LABEL.sub("", line.strip())):
            if not _looks_like_name(part):
                continue
            if labelled or any(len(w) > 2 and _plain(w) in handles for w in part.split()):
                return part
            first = first or part
    return first


MASKFLOW_FIELDS = ["EMAIL", "INDIAN_MOBILE", "PHONE"]


@lru_cache
def _maskflow_available() -> bool:
    try:
        import maskflow_langchain  # noqa: F401
    except Exception as exc:  # optional: the rules below still cover the essentials
        log.warning("maskflow_unavailable", error=str(exc))
        return False
    return True


def _new_maskflow() -> Any | None:
    """A fresh anonymizer per resume, so placeholder numbering never leaks across resumes."""
    if not _maskflow_available():
        return None
    from maskflow_langchain import MaskflowReversibleAnonymizer

    return MaskflowReversibleAnonymizer(patterns_only=True, analyzed_fields=MASKFLOW_FIELDS)


def _name_pattern(name: str | None) -> re.Pattern[str] | None:
    """Matches the name and each of its words, as written, in capitals, and without accents.

    Case matters: a person called Will or Grace must not cost the resume those ordinary words.
    """
    if not name:
        return None
    words = [w.strip(".") for w in name.split()]
    words = [w for w in words if len(w) > 2 and w.lower() not in _PARTICLES]
    forms: set[str] = set()
    for w in [name, *words]:
        bare = unicodedata.normalize("NFKD", w)
        bare = "".join(ch for ch in bare if not unicodedata.combining(ch))
        for v in (w, bare):
            forms |= {v, v.upper(), v.title()}
    parts = [re.escape(f) for f in sorted(forms, key=len, reverse=True)]
    # A personal site such as "ananyarao.dev" names the person too.
    site = [re.escape(_plain(w)) for w in words if len(w) > 3]
    sites = (
        rf"|(?i:\b[\w.-]*(?:{'|'.join(site)})[\w-]*\.(?:com|dev|io|me|in|net|org|co|app)\b\S*)"
        if site
        else ""
    )
    return re.compile(rf"(?:(?<!\w)(?:{'|'.join(parts)})(?!\w){sites})(?:[ \t]+{NAME_TOKEN})*")


def redact_text(text: str, name_re: re.Pattern[str] | None, anonymizer: Any | None = None) -> str:
    out = name_re.sub(NAME_TOKEN, text) if name_re else text
    out = re.sub(rf"{re.escape(NAME_TOKEN)}(?:[ \t]+{re.escape(NAME_TOKEN)})+", NAME_TOKEN, out)
    if anonymizer is not None:
        out = anonymizer.anonymize(out)
    for pattern, replacement in _RULES:
        out = pattern.sub(replacement, out)
    return " ".join(out.split())


def redact_message(text: str, name: str) -> str:
    """Hide identity details in something a known person wrote, such as an interview answer.

    `name` may be a file name when the resume had no readable name; then it is not searched for,
    because words like "resume" would be cut from the answer.
    """
    return redact_text(text, _name_pattern(name) if _looks_like_name(name) else None)


def redact_lines(lines: list[Line], *, use_maskflow: bool = True) -> RedactedResume:
    texts = [line.text for line in lines]
    name = guess_name(texts)
    gh = GITHUB_RE.search("\n".join(texts))
    name_re = _name_pattern(name)
    anonymizer = _new_maskflow() if use_maskflow else None

    redacted = [
        Line(redact_text(line.text, name_re, anonymizer), line.page, line.is_heading)
        for line in lines
    ]
    return RedactedResume(
        lines=[line for line in redacted if line.text],
        candidate_name=name,
        github_username=gh.group(1) if gh else None,
    )
