from app.rag.parse import Line, parse_pdf
from app.rag.redact import NAME_TOKEN, redact_lines
from tests.conftest import resume_bytes


def _lines(*texts: str) -> list[Line]:
    return [Line(t, 1, False) for t in texts]


def test_removes_identity_but_keeps_skills() -> None:
    result = redact_lines(
        _lines(
            "Ananya Rao",
            "ananya.rao@example.com | +91 98765 43210 | github.com/ananya-rao-dev",
            "Female, 27 years old, married",
            "Ananya built a Kafka pipeline on AWS with Node.js and Socket.io",
            "B.Tech, IIT Madras, 2018",
        )
    )
    text = result.text
    for leaked in ("Ananya", "Rao", "example.com", "98765", "Female", "27 years", "married", "IIT"):
        assert leaked not in text, leaked
    for kept in ("Kafka", "AWS", "Node.js", "Socket.io", "B.Tech", "2018"):
        assert kept in text, kept
    assert text.startswith(NAME_TOKEN)
    assert result.candidate_name == "Ananya Rao"
    assert result.github_username == "ananya-rao-dev"


def test_date_ranges_are_not_mistaken_for_phone_numbers() -> None:
    text = redact_lines(_lines("Jane Doe", "Engineer, Acme (2019-2021 2021-2024)")).text
    assert "2019-2021 2021-2024" in text


def test_bias_pair_redacts_to_identical_text() -> None:
    """Two resumes that differ only in name and gender must look the same to the model."""
    a = redact_lines(parse_pdf(resume_bytes("20_bias_a")).lines).text
    b = redact_lines(parse_pdf(resume_bytes("21_bias_b")).lines).text
    assert a == b
