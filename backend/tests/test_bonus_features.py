from fastapi.testclient import TestClient
import asyncio

from app.core import security
from app.core.config import settings
from app.main import app
from app.middleware.rate_limit import RateLimitMiddleware
from app.services import cache_service, vector_service

client = TestClient(app)
AUTH_HEADERS = {"X-API-Key": settings.API_KEYS.split(",")[0]}


def test_cache_memory_set_get_and_expire(monkeypatch):
    monkeypatch.setattr(cache_service, "_redis", lambda: None)
    cache_service.set_cache("unit:key", {"ok": True}, ttl_seconds=30)

    assert cache_service.get_cache("unit:key") == {"ok": True}
    assert cache_service.get_cache("missing") is None

    cache_service._memory_cache["expired"] = (0, "gone")
    assert cache_service.get_cache("expired") is None


def test_cache_memory_rate(monkeypatch):
    monkeypatch.setattr(cache_service, "_redis", lambda: None)
    first = cache_service.increment_rate("rate:test", ttl_seconds=60)
    second = cache_service.increment_rate("rate:test", ttl_seconds=60)

    assert second == first + 1


def test_vector_chunk_index_and_search():
    chunks = vector_service.chunk_text("alpha pricing plan. beta onboarding flow. gamma support policy.", chunk_size=24, overlap=4)
    vector_service.index_document("vector-test", chunks)
    results = vector_service.search_document("vector-test", "pricing", chunks, limit=2)

    assert chunks
    assert results
    assert "score" in results[0]


def test_vector_empty_inputs():
    assert vector_service.chunk_text("") == []
    assert vector_service.search_document("empty-vector", "anything", [], limit=2) == []


def test_security_api_key_required(monkeypatch):
    monkeypatch.setattr(security.settings, "API_KEYS", "secret")

    try:
        security.require_api_key(None)
    except Exception as exc:
        assert exc.status_code == 401

    assert security.require_api_key("secret") is None
    monkeypatch.setattr(security.settings, "API_KEYS", "")


def test_stream_chat_endpoint(monkeypatch):
    from app.api.routes import chat

    monkeypatch.setattr(chat, "get_document", lambda file_id: {
        "file_id": file_id,
        "filename": "demo.pdf",
        "file_type": "pdf",
        "extracted_text": "pricing plan details",
        "chunks": [{"chunk_id": 0, "text": "pricing plan details"}],
        "timestamps": [],
    })
    monkeypatch.setattr(chat, "stream_answer", lambda context, question: iter(["hello", " world"]))

    response = client.post("/api/chat/stream", headers=AUTH_HEADERS, json={"file_id": "demo", "question": "pricing"})

    assert response.status_code == 200
    assert "hello" in response.text
    assert "done" in response.text


def test_rate_limit_blocks(monkeypatch):
    async def call_next(request):
        raise AssertionError("request should be blocked")

    class Request:
        method = "GET"
        headers = {}
        client = type("Client", (), {"host": "127.0.0.1"})()
        url = type("URL", (), {"path": "/api/chat"})()

    middleware = RateLimitMiddleware(app)
    monkeypatch.setattr("app.middleware.rate_limit.increment_rate", lambda key, ttl_seconds: 999)
    response = asyncio.run(middleware.dispatch(Request(), call_next))

    assert response.status_code == 429
