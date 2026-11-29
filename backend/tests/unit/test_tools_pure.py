from datetime import UTC, datetime

from app.agents.critic import evidence_issues
from app.tools.calendar import build_ics, free_slots
from app.tools.email import EmailDraft, find_email, personalise
from app.tools.github import profile_text, summarise


def test_slots_are_weekday_working_hours_and_start_tomorrow_or_later() -> None:
    friday = datetime(2026, 12, 4, 9, 0, tzinfo=UTC)
    slots = free_slots(now=friday, count=6)
    assert len(slots) == 6
    starts = [datetime.fromisoformat(s["start"]) for s in slots]
    assert all(s.weekday() < 5 for s in starts)  # Saturday and Sunday are skipped
    assert all(10 <= s.hour < 17 and s.hour != 13 for s in starts)
    assert starts == sorted(starts) and starts[0].date() > friday.date()
    assert all(
        (datetime.fromisoformat(s["end"]) - datetime.fromisoformat(s["start"])).seconds == 45 * 60
        for s in slots
    )


def test_ics_has_the_fields_calendar_apps_need() -> None:
    ics = build_ics(
        summary="Interview: Backend, Senior",
        start="2026-12-07T10:00:00+05:30",
        end="2026-12-07T10:45:00+05:30",
        attendee_email="a@example.com",
    )
    assert ics.startswith("BEGIN:VCALENDAR") and ics.rstrip().endswith("END:VCALENDAR")
    assert "DTSTART:20261207T043000Z" in ics  # converted to UTC
    assert "SUMMARY:Interview: Backend\\, Senior" in ics  # commas escaped per RFC 5545
    assert "ATTENDEE;RSVP=TRUE:mailto:a@example.com" in ics and "\r\n" in ics


def test_find_email_and_personalise() -> None:
    assert find_email("Ananya Rao\nananya.rao@example.com | +91 98765") == "ananya.rao@example.com"
    assert find_email("no contact here") is None
    out = personalise(EmailDraft(subject="Hi {{name}}", body="Hi {{name}}, join us"), "Ananya Rao")
    assert out.subject == "Hi Ananya" and out.body == "Hi Ananya, join us"


def test_github_summary_skips_forks_and_text_is_citable() -> None:
    repos = [
        {
            "name": "own",
            "language": "Go",
            "stargazers_count": 3,
            "pushed_at": "2026-11-01",
            "fork": False,
        },
        {
            "name": "fork",
            "language": "Rust",
            "stargazers_count": 500,
            "pushed_at": "2026-11-05",
            "fork": True,
        },
    ]
    profile = summarise("alice", repos)
    assert profile["top_languages"] == ["Go"] and profile["last_push"] == "2026-11-01"
    text = profile_text(profile)
    assert "Repository own (Go, 3 stars)" in text and "fork" not in text.replace("forks", "")


def test_evidence_issues_flags_scores_without_quotes() -> None:
    rows = [
        {"criterion": "Kafka", "score": 4.0, "evidence": []},
        {"criterion": "Python", "score": 0.0, "evidence": []},  # a zero needs no evidence
        {"criterion": "SQL", "score": 3.0, "evidence": [{"chunk_id": "c", "quote": "q"}]},
    ]
    issues = evidence_issues(rows)
    assert len(issues) == 1 and issues[0].criterion == "Kafka" and issues[0].missing_evidence
    assert "Cite a verbatim quote" in str(issues[0])
