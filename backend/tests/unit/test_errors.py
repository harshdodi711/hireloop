from app.core.errors import is_quota_error, quota_message


class _Status(Exception):
    def __init__(self, status_code: int) -> None:
        self.status_code = status_code


def test_quota_errors_are_recognised_by_status() -> None:
    assert is_quota_error(_Status(429))
    assert is_quota_error(_Status(402))
    assert not is_quota_error(_Status(500))
    assert not is_quota_error(ValueError())
    assert "rate limit" in quota_message(_Status(429))
    assert "credit" in quota_message(_Status(402))
