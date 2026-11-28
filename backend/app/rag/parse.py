"""PDF resume → clean lines with page numbers and heading flags.

Uses PyMuPDF's span-level output (not plain text) so we can:
- drop invisible text (white, tiny) that is a common prompt-injection trick, and
- detect headings from font weight/size for section-aware chunking.
"""

import re
import statistics
from dataclasses import dataclass, field

import pymupdf

from app.core.errors import InvalidDocumentError

WHITE = 0xFFFFFF
MIN_VISIBLE_SIZE = 4.0
BOLD_FLAG = 1 << 4

INJECTION_PATTERNS = re.compile(
    r"ignore (all |any )?(previous|prior|above) instructions"
    r"|disregard (the )?(previous|above)"
    r"|system prompt"
    r"|you are (an? )?(ai|language model|assistant)"
    r"|(rate|score|rank) (this|me|the) candidate",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Line:
    text: str
    page: int  # 1-based
    is_heading: bool


@dataclass
class ParsedResume:
    lines: list[Line]
    page_count: int
    hidden_spans_removed: int = 0
    flags: list[str] = field(default_factory=list)

    @property
    def text(self) -> str:
        return "\n".join(line.text for line in self.lines)


def _is_hidden(span: dict) -> bool:
    return span["color"] == WHITE or span["size"] < MIN_VISIBLE_SIZE or not span["text"].strip()


def parse_pdf(data: bytes) -> ParsedResume:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:  # PyMuPDF raises several types for bad files
        raise InvalidDocumentError(f"not a readable PDF: {exc}") from exc

    raw: list[tuple[str, int, float, bool]] = []  # text, page, size, bold
    hidden = 0
    with doc:
        for index in range(doc.page_count):
            page_no = index + 1
            for block in doc[index].get_text("dict")["blocks"]:
                for pdf_line in block.get("lines", []):
                    spans = pdf_line["spans"]
                    visible = [s for s in spans if not _is_hidden(s)]
                    hidden += sum(1 for s in spans if s["text"].strip() and _is_hidden(s))
                    if not visible:
                        continue
                    text = " ".join("".join(s["text"] for s in visible).split())
                    size = max(s["size"] for s in visible)
                    bold = all(s["flags"] & BOLD_FLAG or "Bold" in s["font"] for s in visible)
                    raw.append((text, page_no, size, bold))
        page_count = doc.page_count

    if not raw:
        raise InvalidDocumentError("no extractable text (scanned PDF?)")

    body_size = statistics.median(size for _, _, size, _ in raw)
    lines = [
        Line(text, page, is_heading=(len(text) <= 40 and (bold or size >= body_size + 1.5)))
        for text, page, size, bold in raw
    ]

    flags: list[str] = []
    if hidden:
        flags.append("hidden_text_removed")
    if any(INJECTION_PATTERNS.search(line.text) for line in lines):
        flags.append("possible_prompt_injection")
    return ParsedResume(lines, page_count, hidden, flags)
