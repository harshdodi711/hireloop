"""Job description files (.pdf, .docx, .md, .txt) -> clean Markdown for the intake copilot.

DOCX is read with the standard library (it is a zip of XML), so no extra dependency.
"""

import io
import re
import zipfile
from xml.etree import ElementTree as ET

from app.core.errors import InvalidDocumentError
from app.rag.parse import parse_pdf

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
MAX_CHARS = 20_000
_BULLET = re.compile("^\\s*[•●▪◦\\-*–]\\s*")  # noqa: RUF001  (bullet glyphs are intended)


def _pdf_markdown(data: bytes) -> str:
    parsed = parse_pdf(data)
    out: list[str] = []
    for line in parsed.lines:
        text = line.text.strip()
        if line.is_heading:
            out += ["", f"## {text}"]
        elif _BULLET.match(text):
            out.append(f"- {_BULLET.sub('', text)}")
        else:
            out.append(text)
    return "\n".join(out)


def _docx_markdown(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            xml = z.read("word/document.xml")
    except (zipfile.BadZipFile, KeyError) as exc:
        raise InvalidDocumentError(f"not a readable .docx file: {exc}") from exc
    root = ET.fromstring(xml)
    out: list[str] = []
    for p in root.iter(f"{W}p"):
        text = "".join(t.text or "" for t in p.iter(f"{W}t")).strip()
        if not text:
            continue
        style = p.find(f"{W}pPr/{W}pStyle")
        style_name = (style.get(f"{W}val") or "") if style is not None else ""
        if style_name.lower().startswith(("heading", "title")):
            out += ["", f"## {text}"]
        elif p.find(f"{W}pPr/{W}numPr") is not None or _BULLET.match(text):
            out.append(f"- {_BULLET.sub('', text)}")
        else:
            out.append(text)
    return "\n".join(out)


def to_markdown(filename: str, data: bytes) -> str:
    name = filename.lower()
    if name.endswith(".pdf"):
        text = _pdf_markdown(data)
    elif name.endswith(".docx"):
        text = _docx_markdown(data)
    elif name.endswith((".md", ".txt")):
        text = data.decode("utf-8", errors="replace")
    else:
        raise InvalidDocumentError("upload a .pdf, .docx, .md or .txt job description")
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) < 20:
        raise InvalidDocumentError("the file has almost no readable text")
    return text[:MAX_CHARS]
