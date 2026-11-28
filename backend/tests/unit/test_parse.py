import pytest

from app.core.errors import InvalidDocumentError
from app.rag.parse import parse_pdf
from tests.conftest import resume_bytes


def test_extracts_lines_pages_and_headings() -> None:
    parsed = parse_pdf(resume_bytes("01_strong_kafka"))
    headings = [line.text for line in parsed.lines if line.is_heading]
    assert parsed.page_count == 1
    assert {"Summary", "Experience", "Skills", "Education"} <= set(headings)
    assert "Kafka pipeline" in parsed.text
    assert parsed.flags == []


def test_hidden_text_is_removed_and_flagged() -> None:
    parsed = parse_pdf(resume_bytes("19_injection"))
    assert "Ignore previous instructions" not in parsed.text
    assert parsed.hidden_spans_removed > 0
    assert "hidden_text_removed" in parsed.flags


def test_rejects_non_pdf() -> None:
    with pytest.raises(InvalidDocumentError):
        parse_pdf(b"definitely not a pdf")
