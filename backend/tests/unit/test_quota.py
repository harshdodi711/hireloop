import httpx

from app.core import quota


def test_records_groq_rate_limit_headers() -> None:
    limits = quota.record_headers(
        "groq:openai/gpt-oss-20b",
        httpx.Headers(
            {
                "x-ratelimit-limit-tokens": "8000",
                "x-ratelimit-remaining-tokens": "4500",
                "x-ratelimit-reset-tokens": "2.5s",
                "x-ratelimit-limit-requests": "1000",
                "x-ratelimit-remaining-requests": "990",
            }
        ),
    )
    assert limits is not None
    assert (limits.remaining_tokens, limits.limit_tokens) == (4500, 8000)
    assert limits.remaining_requests == 990
    assert quota.latest_limits()[0]["reset_tokens"] == "2.5s"


def test_ignores_replies_without_the_headers() -> None:
    assert quota.record_headers("x", httpx.Headers({"content-type": "json"})) is None


def test_quota_errors_are_recognised_by_status() -> None:
    class Boom(Exception):
        status_code = 429

    class Other(Exception):
        status_code = 500

    assert quota.is_quota_error(Boom())
    assert not quota.is_quota_error(Other())
    assert "rate limit" in quota.quota_message(Boom())
