"""Interview scheduling without Google OAuth: working-hours slots plus an .ics invite.

An .ics attachment opens in Gmail, Outlook and Apple Calendar, so the MVP needs no calendar API.
"""

import uuid
from datetime import UTC, date, datetime, timedelta, timezone

from app.config import get_settings
from app.tools.base import guarded_tool


def _tz() -> timezone:
    return timezone(timedelta(minutes=get_settings().interview_utc_offset_minutes))


def free_slots(
    *, now: datetime | None = None, count: int = 5, days_ahead: int = 14
) -> list[dict[str, str]]:
    """The next `count` interview slots inside working hours, weekdays only.

    Starts are on the hour, skip the 13:00 lunch hour, and begin at least a day from `now`.
    """
    s = get_settings()
    tz = _tz()
    now = (now or datetime.now(UTC)).astimezone(tz)
    first_day: date = (now + timedelta(days=1)).date()
    length = timedelta(minutes=s.interview_slot_minutes)
    slots: list[dict[str, str]] = []
    for offset in range(days_ahead):
        day = first_day + timedelta(days=offset)
        if day.weekday() >= 5:
            continue
        for hour in range(s.interview_day_start_hour, s.interview_day_end_hour):
            if hour == 13:
                continue
            start = datetime(day.year, day.month, day.day, hour, tzinfo=tz)
            if start + length > datetime(
                day.year, day.month, day.day, s.interview_day_end_hour, tzinfo=tz
            ):
                continue
            slots.append({"start": start.isoformat(), "end": (start + length).isoformat()})
            if len(slots) == count:
                return slots
    return slots


def _ics_time(iso: str) -> str:
    return datetime.fromisoformat(iso).astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def build_ics(
    *,
    summary: str,
    start: str,
    end: str,
    attendee_email: str,
    description: str = "",
    uid: str | None = None,
) -> str:
    s = get_settings()
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//HireLoop//Interview//EN",
        "METHOD:REQUEST",
        "BEGIN:VEVENT",
        f"UID:{uid or uuid.uuid4()}@hireloop",
        f"DTSTAMP:{datetime.now(UTC).strftime('%Y%m%dT%H%M%SZ')}",
        f"DTSTART:{_ics_time(start)}",
        f"DTEND:{_ics_time(end)}",
        f"SUMMARY:{_escape(summary)}",
        f"DESCRIPTION:{_escape(description)}",
        f"ORGANIZER;CN={_escape(s.interviewer_name)}:mailto:{s.interviewer_email}",
        f"ATTENDEE;RSVP=TRUE:mailto:{attendee_email}",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    return "\r\n".join(lines) + "\r\n"


@guarded_tool(name="find_free_slots")
async def find_free_slots(count: int = 5) -> list[dict[str, str]]:
    return free_slots(count=count)


@guarded_tool(name="create_invite", side_effect=True)
async def create_invite(
    *, summary: str, start: str, end: str, attendee_email: str, description: str = ""
) -> str:
    """Build the .ics text. Runs only with the approval that also covers the email."""
    return build_ics(
        summary=summary,
        start=start,
        end=end,
        attendee_email=attendee_email,
        description=description,
    )
