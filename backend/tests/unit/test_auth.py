import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import auth as auth_routes
from app.config import get_settings
from app.core import auth


@pytest.fixture
def enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_PASSWORD", "s3cret")
    monkeypatch.setenv("AUTH_EMAIL", "me@x.com")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_token_roundtrip_and_tamper(enabled: None) -> None:
    token, _ = auth.issue_token("Me@x.com")
    assert auth.verify_token(token) == "me@x.com"
    assert auth.verify_token(token[:-2] + "00") is None
    assert auth.verify_token("garbage") is None


def test_expired_token_rejected(enabled: None, monkeypatch: pytest.MonkeyPatch) -> None:
    token, _ = auth.issue_token("me@x.com")
    real = time.time
    monkeypatch.setattr(time, "time", lambda: real() + 13 * 3600)
    assert auth.verify_token(token) is None


def test_login_flow(enabled: None) -> None:
    app = FastAPI()
    app.include_router(auth_routes.router)
    client = TestClient(app)
    assert (
        client.post("/auth/login", json={"email": "me@x.com", "password": "no"}).status_code == 401
    )
    res = client.post("/auth/login", json={"email": " ME@x.com ", "password": "s3cret"})
    assert res.status_code == 200
    token = res.json()["token"]
    assert client.get("/auth/me").status_code == 401
    ok = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert ok.json() == {"email": "me@x.com", "auth_enabled": True}
    assert client.get(f"/auth/me?token={token}").status_code == 200  # EventSource path


def test_disabled_when_no_password() -> None:
    get_settings.cache_clear()
    assert not auth.auth_enabled()
    assert not auth.check_credentials("recruiter@hireloop.dev", "")
