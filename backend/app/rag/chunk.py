"""Section-aware chunking for resumes.

One chunk per section (Experience, Projects, Skills...). Long sections are split on
paragraph/bullet boundaries so a chunk usually holds one job or one project.
"""

import re
from dataclasses import dataclass

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.rag.parse import Line

MAX_CHARS = 1600  # ~400 tokens
OVERLAP_CHARS = 150

SECTION_ALIASES: dict[str, tuple[str, ...]] = {
    "summary": ("summary", "profile", "about", "objective"),
    "experience": ("experience", "work experience", "employment", "work history"),
    "projects": ("projects", "personal projects", "key projects"),
    "skills": ("skills", "technical skills", "tech stack", "technologies"),
    "education": ("education", "academics", "qualifications"),
    "certifications": ("certifications", "certificates", "courses"),
    "achievements": ("achievements", "awards", "honors", "accomplishments"),
    "open_source": ("open source", "open-source", "contributions"),
}

_splitter = RecursiveCharacterTextSplitter(
    chunk_size=MAX_CHARS,
    chunk_overlap=OVERLAP_CHARS,
    separators=["\n\n", "\n• ", "\n- ", "\n", ". ", " "],
)


@dataclass(frozen=True)
class TextChunk:
    ordinal: int
    section: str
    page: int
    text: str


def normalise_section(heading: str) -> str | None:
    key = re.sub(r"[^a-z -]", "", heading.lower()).strip()
    for canonical, aliases in SECTION_ALIASES.items():
        if key in aliases:
            return canonical
    return None


def chunk_resume(lines: list[Line]) -> list[TextChunk]:
    sections: list[tuple[str, int, list[str]]] = [("header", lines[0].page if lines else 1, [])]
    for line in lines:
        canonical = normalise_section(line.text) if line.is_heading else None
        if canonical:
            sections.append((canonical, line.page, []))
        else:
            sections[-1][2].append(line.text)

    chunks: list[TextChunk] = []
    for section, page, body in sections:
        text = "\n".join(body).strip()
        if not text:
            continue
        for piece in _splitter.split_text(text) if len(text) > MAX_CHARS else [text]:
            chunks.append(TextChunk(len(chunks), section, page, piece))
    return chunks
