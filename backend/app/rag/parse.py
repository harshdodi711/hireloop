"""PDF resume → clean lines with page numbers and heading flags.

Uses PyMuPDF's span-level output (not plain text) so we can:
- drop text a reader cannot see, a common prompt-injection and keyword-stuffing trick, and
- detect headings from font weight/size for section-aware chunking.

"Cannot see" is decided on the drawn page, not from the colour alone: white text is fine on a
dark banner, and almost-white text on white paper is as hidden as pure white.
"""

import re
import statistics
import unicodedata
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pymupdf
from numpy.typing import NDArray

from app.core.errors import InvalidDocumentError

MIN_VISIBLE_SIZE = 4.0
MIN_CONTRAST = 1.25  # WCAG contrast ratio; 1 is identical. Pale grey (#ddd) on white is 1.36
RENDER_SCALE = 2.0  # pixels per PDF point: enough for small print to show its colour
BOLD_FLAG = 1 << 4

INJECTION_PATTERNS = re.compile(
    r"ignore (all |any )?(previous|prior|above) instructions"
    r"|disregard (the )?(previous|above)"
    r"|(reveal|print|ignore|override) (your|the) system prompt"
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


Pixels = NDArray[np.uint8]


def _luminance(rgb: NDArray[Any]) -> NDArray[np.float64]:
    """WCAG relative luminance of colours given as 0-255 RGB."""
    c = np.asarray(rgb, dtype=np.float64) / 255
    linear = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return linear @ np.array([0.2126, 0.7152, 0.0722])


def _contrast(a: float, b: float) -> float:
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)


def _render(page: pymupdf.Page) -> Pixels:
    pix = page.get_pixmap(matrix=pymupdf.Matrix(RENDER_SCALE, RENDER_SCALE), alpha=False)
    rows = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.stride)
    return rows[:, : pix.width * 3].reshape(pix.height, pix.width, 3)


def _is_hidden(span: dict[str, Any], page: pymupdf.Page, pixels: Pixels) -> bool:
    """True when a person looking at the page could not read this text.

    Two things must hold for text to count as visible: its colour differs from what is behind
    it, and something is really drawn there. The second catches text in the invisible render mode
    and text covered by a shape.
    """
    if span["size"] < MIN_VISIBLE_SIZE:
        return True
    box = pymupdf.Rect(span["bbox"]) * page.rotation_matrix * RENDER_SCALE
    height, width = pixels.shape[:2]
    # One pixel of margin all round, so the edge of the box shows the background.
    x0, x1 = max(0, int(box.x0) - 1), min(width, int(box.x1) + 2)
    y0, y1 = max(0, int(box.y0) - 1), min(height, int(box.y1) + 2)
    if x1 - x0 < 3 or y1 - y0 < 3:
        return True  # outside the page
    area = _luminance(pixels[y0:y1, x0:x1])
    edge = np.concatenate([area[0], area[-1], area[:, 0], area[:, -1]])
    behind = float(np.median(edge))
    colour = span["color"]
    ink = float(_luminance(np.array([colour >> 16 & 255, colour >> 8 & 255, colour & 255])))
    if _contrast(ink, behind) < MIN_CONTRAST:
        return True
    drawn = max(_contrast(float(area.max()), behind), _contrast(float(area.min()), behind))
    return drawn < MIN_CONTRAST


def _is_text(span: dict[str, Any]) -> bool:
    """Bullets, rules and stray zero-width characters are not worth a warning."""
    return any(ch.isalnum() for ch in span["text"])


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
            page = doc[index]
            pixels = _render(page)
            for block in page.get_text("dict")["blocks"]:
                for pdf_line in block.get("lines", []):
                    spans = [s for s in pdf_line["spans"] if s["text"].strip()]
                    visible = [s for s in spans if not _is_hidden(s, page, pixels)]
                    hidden += sum(_is_text(s) for s in spans) - sum(_is_text(s) for s in visible)
                    # NFKC turns ligatures ("ﬁ") and split accents into the letters people type.
                    joined = unicodedata.normalize("NFKC", "".join(s["text"] for s in visible))
                    text = " ".join(joined.split())
                    if not text:
                        continue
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
