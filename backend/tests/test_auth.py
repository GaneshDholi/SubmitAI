from fastapi.testclient import TestClient

from app.main import app
from app.services import auth_service

client = TestClient(app)


def test_register_login_verify_and_reset(monkeypatch):
    auth_service._memory_users.clear()
    monkeypatch.setattr(auth_service, "_with_users", lambda operation, fallback: fallback())

    register = client.post("/api/auth/register", json={
        "name": "Alex Sterling",
        "email": "alex@example.com",
        "password": "password123",
    })
    assert register.status_code == 200
    data = register.json()
    assert data["access_token"] == ""
    token = next(iter(auth_service._memory_users.values()))["verification_token"]
    assert token.isdigit()
    assert len(token) == 6

    login_before_verify = client.post("/api/auth/login", json={
        "email": "alex@example.com",
        "password": "password123",
    })
    assert login_before_verify.status_code == 403

    verify = client.post("/api/auth/verify", json={"token": token})
    assert verify.status_code == 200
    assert verify.json()["user"]["is_verified"] is True

    login = client.post("/api/auth/login", json={
        "email": "alex@example.com",
        "password": "password123",
    })
    assert login.status_code == 200

    forgot = client.post("/api/auth/forgot-password", json={"email": "alex@example.com"})
    assert forgot.status_code == 200
    reset_token = next(iter(auth_service._memory_users.values()))["reset_token"]
    assert reset_token.isdigit()
    assert len(reset_token) == 6

    reset = client.post("/api/auth/reset-password", json={
        "token": reset_token,
        "password": "newpassword123",
    })
    assert reset.status_code == 200

    new_login = client.post("/api/auth/login", json={
        "email": "alex@example.com",
        "password": "newpassword123",
    })
    assert new_login.status_code == 200


def test_duplicate_register_and_bad_login(monkeypatch):
    auth_service._memory_users.clear()
    monkeypatch.setattr(auth_service, "_with_users", lambda operation, fallback: fallback())

    payload = {"name": "Alex", "email": "dupe@example.com", "password": "password123"}
    assert client.post("/api/auth/register", json=payload).status_code == 200
    assert client.post("/api/auth/register", json=payload).status_code == 409
    assert client.post("/api/auth/login", json={"email": "dupe@example.com", "password": "wrongpass"}).status_code == 401


def test_google_login_requires_config(monkeypatch):
    monkeypatch.setattr("app.api.routes.auth.settings.GOOGLE_CLIENT_ID", None)

    response = client.post("/api/auth/google", json={"credential": "token"})

    assert response.status_code == 501


def test_google_login_success(monkeypatch):
    auth_service._memory_users.clear()
    monkeypatch.setattr(auth_service, "_with_users", lambda operation, fallback: fallback())
    monkeypatch.setattr("app.api.routes.auth.settings.GOOGLE_CLIENT_ID", "client-id")

    class FakeResponse:
        status_code = 200

        @staticmethod
        def json():
            return {
                "aud": "client-id",
                "email": "google@example.com",
                "email_verified": "true",
                "name": "Google User",
            }

    monkeypatch.setattr("app.api.routes.auth.requests.get", lambda *args, **kwargs: FakeResponse())

    response = client.post("/api/auth/google", json={"credential": "google-token"})

    assert response.status_code == 200
    assert response.json()["user"]["email"] == "google@example.com"
