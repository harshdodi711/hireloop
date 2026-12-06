"""Domain errors. Tools raise Transient (retried) or Permanent (not retried) errors."""


class HireLoopError(Exception):
    """Base class for expected, handled errors."""


class NotFoundError(HireLoopError):
    pass


class InvalidDocumentError(HireLoopError):
    """The uploaded file could not be parsed as a resume."""


class TransientError(HireLoopError):
    """Temporary failure (rate limit, 5xx, timeout). Safe to retry."""


class PermanentError(HireLoopError):
    """Failure that retrying will not fix (4xx, bad input)."""


class NotAuthorizedError(HireLoopError):
    """A side-effecting action was attempted without an approved approval."""


class ConflictError(HireLoopError):
    """The request does not fit the current state (for example, a run is already in progress)."""


class QuotaExceededError(PermanentError):
    """The provider refused a call for a limit or a spent quota. Retrying at once will not help."""


def is_quota_error(exc: BaseException) -> bool:
    """A 429 (rate limit) or 402 (payment / quota) from any provider's SDK."""
    return getattr(exc, "status_code", None) in (402, 429)


def quota_message(exc: BaseException) -> str:
    if getattr(exc, "status_code", None) == 402:
        return "The AI provider's quota or credit is used up. Top it up or switch model."
    return "The AI provider's rate limit was reached. Wait a minute and retry."


class CriticRejectedError(PermanentError):
    """The critic still found unsupported scores after the allowed re-screens."""
