"""A crash must reach the browser as JSON with CORS headers, not as a blocked response."""

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app

ORIGIN = "http://localhost:3000"


def _client() -> TestClient:
    app = create_app()

    async def boom() -> None:
        raise ValueError("API key required for Gemini Developer API")

    app.add_api_route("/boom", boom)
    # No `with`: the lifespan (database, graph) is not needed for this.
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def cors(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", ORIGIN)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_crash_is_json_with_cors_and_message(cors: None) -> None:
    res = _client().get("/boom", headers={"origin": ORIGIN})
    assert res.status_code == 500
    assert res.headers["access-control-allow-origin"] == ORIGIN
    body = res.json()
    assert body["error"] == "InternalServerError"
    assert "ValueError" in body["detail"] and "API key required" in body["detail"]


def test_prod_hides_internals(cors: None, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV", "prod")
    get_settings.cache_clear()
    res = _client().get("/boom", headers={"origin": ORIGIN})
    assert res.status_code == 500
    assert res.headers["access-control-allow-origin"] == ORIGIN
    assert "API key" not in res.json()["detail"]
