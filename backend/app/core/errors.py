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


class CriticRejectedError(PermanentError):
    """The critic still found unsupported scores after the allowed re-screens."""
