import re

import pytest

from app.rag.parse import Line, parse_pdf
from app.rag.redact import NAME_TOKEN, redact_lines
from tests.conftest import SAMPLES, resume_bytes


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


@pytest.mark.parametrize(
    ("lines", "name"),
    [
        (["Curriculum Vitae", "Alice Johnson", "Alice led the migration"], "Alice Johnson"),
        (["Software Engineer", "Alice Johnson", "Alice led the migration"], "Alice Johnson"),
        (["Alice Johnson | Backend Engineer", "Alice led the migration"], "Alice Johnson"),
        (["Name: Alice Johnson", "Alice led the migration"], "Alice Johnson"),
        (["ALICE JOHNSON", "Alice led the migration"], "ALICE JOHNSON"),
        (["José García", "José led the migration", "Jose Garcia, 2024"], "José García"),
        (["Ludwig van Beethoven", "Beethoven led the migration"], "Ludwig van Beethoven"),
        # Two lines read like a name; the email address says which one is the person.
        (["Acme Widgets", "Priya Nair", "priya.nair@example.com"], "Priya Nair"),
    ],
)
def test_finds_and_removes_the_name_wherever_it_stands(lines: list[str], name: str) -> None:
    result = redact_lines(_lines(*lines))
    assert result.candidate_name == name
    for word in name.split():
        if len(word) > 3:
            assert word.lower() not in result.text.lower(), result.text


@pytest.mark.parametrize("first", ["Software Engineer", "Curriculum Vitae", "Work Experience"])
def test_a_title_or_heading_is_never_taken_for_a_name(first: str) -> None:
    result = redact_lines(_lines(first, "Software Engineer at Acme, built software"))
    assert result.candidate_name is None
    assert result.lines[1].text == "Software Engineer at Acme, built software"


def test_a_name_that_is_also_a_word_costs_only_the_name() -> None:
    text = redact_lines(
        _lines("Will Grace", "Will handled releases that will ship with grace")
    ).text
    assert text.splitlines()[1] == f"{NAME_TOKEN} handled releases that will ship with grace"


def test_a_personal_site_is_removed() -> None:
    text = redact_lines(_lines("Ananya Rao", "ananyarao.dev", "Built Kafka pipelines")).text
    assert "ananya" not in text.lower() and "Kafka" in text


def test_every_sample_resume_gives_up_its_name() -> None:
    for path in sorted((SAMPLES / "resumes").glob("*.pdf")):
        parsed = parse_pdf(path.read_bytes())
        result = redact_lines(parsed.lines)
        assert result.candidate_name == parsed.lines[0].text, path.name
        for word in result.candidate_name.split():
            assert not re.search(rf"\b{word}\b", result.text), f"{path.name}: {word}"
