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

GITHUB_RE = re.compile(r"github\.com/([A-Za-z0-9-]{1,39})(?![\w-])", re.IGNORECASE)
NAME_LINE_RE = re.compile(r"^[A-Z][a-zA-Z.'-]+(?: [A-Z][a-zA-Z.'-]+){1,3}$")


@dataclass(frozen=True)
class RedactedResume:
    lines: list[Line]
    candidate_name: str | None
    github_username: str | None

    @property
    def text(self) -> str:
        return "\n".join(line.text for line in self.lines)


def guess_name(lines: list[str]) -> str | None:
    """Resumes almost always start with the candidate's name."""
    for line in lines[:3]:
        if NAME_LINE_RE.match(line.strip()):
            return line.strip()
    return None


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
    if not name:
        return None
    parts = [re.escape(name)] + [re.escape(p) for p in name.split() if len(p) > 2]
    return re.compile(r"\b(?:" + "|".join(parts) + r")\b(?:[ \t]+" + NAME_TOKEN + ")*")


def redact_text(text: str, name_re: re.Pattern[str] | None, anonymizer: Any | None = None) -> str:
    out = name_re.sub(NAME_TOKEN, text) if name_re else text
    out = re.sub(rf"{re.escape(NAME_TOKEN)}(?:[ \t]+{re.escape(NAME_TOKEN)})+", NAME_TOKEN, out)
    if anonymizer is not None:
        out = anonymizer.anonymize(out)
    for pattern, replacement in _RULES:
        out = pattern.sub(replacement, out)
    return " ".join(out.split())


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
