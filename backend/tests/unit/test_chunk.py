from app.rag.chunk import MAX_CHARS, chunk_resume, normalise_section
from app.rag.parse import Line, parse_pdf
from tests.conftest import resume_bytes


def test_section_aliases() -> None:
    assert normalise_section("WORK EXPERIENCE") == "experience"
    assert normalise_section("Technical Skills:") == "skills"
    assert normalise_section("Kafka pipeline") is None


def test_chunks_follow_resume_sections() -> None:
    chunks = chunk_resume(parse_pdf(resume_bytes("01_strong_kafka")).lines)
    sections = [c.section for c in chunks]
    assert sections[0] == "header"
    assert {"summary", "experience", "projects", "skills", "education"} <= set(sections)
    assert [c.ordinal for c in chunks] == list(range(len(chunks)))
    experience = next(c for c in chunks if c.section == "experience")
    assert "Kafka pipeline" in experience.text


def test_long_sections_are_split() -> None:
    lines = [Line("Experience", 1, True)] + [
        Line(f"- Built service {i} with Python, Kafka and PostgreSQL on AWS.", 1, False)
        for i in range(80)
    ]
    chunks = chunk_resume(lines)
    assert len(chunks) > 1
    assert all(c.section == "experience" and len(c.text) <= MAX_CHARS for c in chunks)
