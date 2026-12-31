"""Single-recruiter login. Credentials live in the environment; sessions are signed tokens.

Stateless on purpose: no user table, so nothing to migrate. Set AUTH_PASSWORD to turn it on;
left empty, the API stays open (tests and offline dev).
"""

import base64
import hashlib
import hmac
import secrets
import time

from fastapi import HTTPException, Request, status

from app.config import PLACEHOLDER_SECRET, get_settings
from app.core.logging import log

# Signs sessions when AUTH_SECRET is not set: safe, but a restart signs everyone out.
_TEMPORARY_KEY = secrets.token_bytes(32)


def auth_enabled() -> bool:
    return bool(get_settings().auth_password.get_secret_value())


def _has_secret() -> bool:
    return get_settings().auth_secret.get_secret_value() not in ("", PLACEHOLDER_SECRET)


def warn_if_unsafe() -> None:
    """Say at startup what the login settings leave open."""
    if auth_enabled() and not _has_secret():
        log.warning("auth_secret_not_set", effect="everyone is signed out when the API restarts")
    if not auth_enabled() and get_settings().env == "prod":
        log.warning("login_is_off", effect="anyone with the address can read every candidate")


def _sign(payload: str) -> str:
    key = get_settings().auth_secret.get_secret_value().encode()
    if not _has_secret():
        key = _TEMPORARY_KEY
    return hmac.new(key, payload.encode(), hashlib.sha256).hexdigest()


def check_credentials(email: str, password: str) -> bool:
    s = get_settings()
    ok_email = hmac.compare_digest(email.strip().lower().encode(), s.auth_email.lower().encode())
    ok_pass = hmac.compare_digest(password.encode(), s.auth_password.get_secret_value().encode())
    return auth_enabled() and ok_email and ok_pass


def issue_token(email: str) -> tuple[str, int]:
    """Return (token, expires_at_unix)."""
    expires = int(time.time()) + get_settings().auth_token_hours * 3600
    body = base64.urlsafe_b64encode(f"{email.strip().lower()}|{expires}".encode()).decode()
    return f"{body}.{_sign(body)}", expires


def verify_token(token: str) -> str | None:
    """Return the email if the token is genuine and unexpired, else None."""
    body, _, sig = token.partition(".")
    if not body or not hmac.compare_digest(sig.encode(), _sign(body).encode()):
        return None
    try:
        email, expires = base64.urlsafe_b64decode(body.encode()).decode().rsplit("|", 1)
        return email if int(expires) > time.time() else None
    except ValueError:
        return None


def require_user(request: Request) -> str:
    """Dependency: the signed-in recruiter's email, or 401.

    Browsers cannot set headers on EventSource, so `?token=` is accepted as well.
    """
    if not auth_enabled():
        return get_settings().auth_email
    header = request.headers.get("authorization", "")
    token = (
        header[7:]
        if header.lower().startswith("bearer ")
        else request.query_params.get("token", "")
    )
    email = verify_token(token) if token else None
    if email is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return email
