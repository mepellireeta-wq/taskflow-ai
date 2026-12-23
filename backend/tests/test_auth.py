"""Tests for multi-user registration, login, JWT validation, isolation, and owner user counts."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.core.security import create_access_token
from app.db.database import Base, create_db_engine, get_db, init_db
from app.main import create_app


@pytest.fixture()
def auth_client(tmp_path, monkeypatch):
    db_file = tmp_path / "test_auth.db"
    test_engine = create_db_engine(f"sqlite:///{db_file}")
    init_db(test_engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        yield client, monkeypatch

    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def _register_and_headers(client, email: str, name: str, password: str = "secret123"):
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "display_name": name, "password": password},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, reg.json()["user"]


def test_unauthenticated_requests_rejected(auth_client):
    client, _ = auth_client
    assert client.get("/api/tasks").status_code == 401
    assert client.get("/api/bootstrap").status_code == 401
    assert client.get("/api/graph").status_code == 401
    assert client.get("/api/rewards").status_code == 401
    assert client.get("/api/analytics").status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/admin/users-summary").status_code == 401

    assert client.get("/api/health").status_code == 200


def test_register_login_duplicate_email_and_expired_token(auth_client):
    client, _ = auth_client
    headers, user = _register_and_headers(client, "alice@example.com", "Alice")
    assert user["email"] == "alice@example.com"

    dup = client.post(
        "/api/auth/register",
        json={"email": "ALICE@example.com", "display_name": "Alice2", "password": "secret123"},
    )
    assert dup.status_code == 400

    bad_login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "secret123"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["id"] == user["id"]

    boot = client.get("/api/bootstrap", headers=headers)
    assert boot.status_code == 200
    assert boot.json()["user"]["email"] == "alice@example.com"

    expired_token = create_access_token(user_id=user["id"], email=user["email"], expires_minutes=-5)
    assert (
        client.get("/api/tasks", headers={"Authorization": f"Bearer {expired_token}"}).status_code
        == 401
    )


def test_multi_user_data_isolation_and_owner_only_user_counts(auth_client):
    client, monkeypatch = auth_client
    monkeypatch.setenv("ADMIN_EMAIL", "owner@edu.org")
    get_settings.cache_clear()

    owner_headers, owner_user = _register_and_headers(client, "owner@edu.org", "Owner")
    bob_headers, bob_user = _register_and_headers(client, "bob@edu.org", "Bob")

    assert owner_user["is_admin"] is True
    assert bob_user["is_admin"] is False

    assert client.get("/api/admin/users-summary", headers=bob_headers).status_code == 403
    assert client.get("/api/bootstrap", headers=bob_headers).json()["admin_summary"] is None

    admin_res = client.get("/api/admin/users-summary", headers=owner_headers)
    assert admin_res.status_code == 200
    assert admin_res.json() == {
        "total_users": 2,
        "recent_signups_7d": 2,
    }

    monkeypatch.setenv("ADMIN_EMAIL", "")
    get_settings.cache_clear()
    assert client.get("/api/admin/users-summary", headers=owner_headers).status_code == 403

    owner_task = client.post(
        "/api/tasks",
        json={"title": "Owner Private Task", "estimated_duration": 45, "priority": "High"},
        headers=owner_headers,
    ).json()
    assert client.get("/api/tasks", headers=bob_headers).json() == []
    assert client.get(f"/api/tasks/{owner_task['id']}", headers=bob_headers).status_code == 404


def test_register_queues_welcome_email_when_smtp_configured(auth_client):
    client, monkeypatch = auth_client
    sent_to = []

    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("SMTP_USER", "")
    monkeypatch.setenv("SMTP_PASSWORD", "")
    get_settings.cache_clear()

    no_smtp_res = client.post(
        "/api/auth/register",
        json={"email": "nosmtp@edu.org", "display_name": "NoSmtp", "password": "secret123"},
    )
    assert no_smtp_res.status_code == 201
    assert no_smtp_res.json()["welcome_email_queued"] is False

    monkeypatch.setenv("SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setenv("SMTP_USER", "bot@gmail.com")
    monkeypatch.setenv("SMTP_PASSWORD", "app-pass")
    get_settings.cache_clear()
    monkeypatch.setattr(
        "app.api.routes.auth.send_welcome_email",
        lambda recipient_email, display_name: sent_to.append((recipient_email, display_name)) or True,
    )

    with_smtp_res = client.post(
        "/api/auth/register",
        json={"email": "hello@edu.org", "display_name": "Hello User", "password": "secret123"},
    )
    assert with_smtp_res.status_code == 201
    assert with_smtp_res.json()["welcome_email_queued"] is True
    assert sent_to == [("hello@edu.org", "Hello User")]


def test_send_welcome_email_uses_brevo_https_api(monkeypatch):
    from types import SimpleNamespace
    from app.services.email_service import brevo_is_configured, send_welcome_email

    monkeypatch.setenv("BREVO_API_KEY", "xkeysib-test-123")
    monkeypatch.setenv("BREVO_SENDER_EMAIL", "owner@gmail.com")
    get_settings.cache_clear()

    assert brevo_is_configured() is True
    captured = {}

    def fake_post(url, headers=None, json=None, timeout=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        return SimpleNamespace(status_code=201, text='{"messageId":"1"}')

    monkeypatch.setattr("app.services.email_service.httpx.post", fake_post)
    assert send_welcome_email("student@gmail.com", "Student One") is True
    assert captured["url"] == "https://api.brevo.com/v3/smtp/email"
    assert captured["headers"]["api-key"] == "xkeysib-test-123"
    assert captured["json"]["sender"]["email"] == "owner@gmail.com"
    assert captured["json"]["to"] == [{"email": "student@gmail.com", "name": "Student One"}]
