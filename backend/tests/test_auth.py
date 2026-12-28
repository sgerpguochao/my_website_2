from datetime import timedelta

from sqlalchemy import select

from app.models import User
from app.security import create_token, sha256_hex, verify_password
from tests.conftest import TestingSessionLocal

VALID_BODY = {"username": "alice_01", "password": "secret1234"}


def test_register_success_returns_201_and_hashes_password(client):
    resp = client.post("/api/auth/register", json=VALID_BODY)
    assert resp.status_code == 201
    data = resp.json()
    assert data["access_token"]
    assert data["refresh_token"]
    assert data["token_type"] == "bearer"

    with TestingSessionLocal() as session:
        user = session.scalar(select(User).where(User.username == "alice_01"))
        assert user is not None
        assert user.hashed_password != "secret1234"
        assert verify_password("secret1234", user.hashed_password)
        assert user.level == 1
        assert user.streak_days == 0
        assert user.avatar_url
        assert user.refresh_token_hash == sha256_hex(data["refresh_token"])


def test_register_duplicate_username_returns_409_without_overwrite(client):
    r1 = client.post("/api/auth/register", json=VALID_BODY)
    assert r1.status_code == 201

    r2 = client.post(
        "/api/auth/register",
        json={"username": "alice_01", "password": "otherpass999"},
    )
    assert r2.status_code == 409
    assert "access_token" not in r2.json()

    login_old = client.post("/api/auth/login", json=VALID_BODY)
    assert login_old.status_code == 200
    login_new = client.post(
        "/api/auth/login",
        json={"username": "alice_01", "password": "otherpass999"},
    )
    assert login_new.status_code == 401


def test_register_invalid_username_or_password_returns_422_and_no_row(client, db_session):
    for bad in [
        {"username": "a!", "password": "secret1234"},
        {"username": "good_name", "password": "12345"},
    ]:
        resp = client.post("/api/auth/register", json=bad)
        assert resp.status_code == 422
        assert "access_token" not in resp.json()

    db_session.expire_all()
    assert db_session.scalar(select(User)) is None


def test_login_success_returns_200(client):
    client.post("/api/auth/register", json=VALID_BODY)
    resp = client.post("/api/auth/login", json=VALID_BODY)
    assert resp.status_code == 200
    assert resp.json()["access_token"]
    assert resp.json()["refresh_token"]
    assert resp.json()["token_type"] == "bearer"


def test_login_wrong_password_or_unknown_user_uniform_401(client):
    client.post("/api/auth/register", json=VALID_BODY)
    r_wrong = client.post(
        "/api/auth/login",
        json={"username": "alice_01", "password": "123"},
    )
    r_missing = client.post(
        "/api/auth/login",
        json={"username": "ghost_99", "password": "secret1234"},
    )
    assert r_wrong.status_code == 401
    assert r_missing.status_code == 401
    assert r_wrong.json()["detail"] == r_missing.json()["detail"]
    assert "access_token" not in r_wrong.json() and "access_token" not in r_missing.json()


def test_refresh_success_rotates_and_differs(client):
    reg = client.post("/api/auth/register", json=VALID_BODY).json()
    old_refresh = reg["refresh_token"]

    resp = client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
    assert resp.status_code == 200
    data = resp.json()
    assert data["access_token"]
    assert data["refresh_token"] != old_refresh
    assert data["token_type"] == "bearer"


def test_refresh_replay_old_token_401_and_new_token_still_valid(client):
    r0 = client.post("/api/auth/register", json=VALID_BODY).json()["refresh_token"]
    r1 = client.post("/api/auth/refresh", json={"refresh_token": r0}).json()["refresh_token"]

    replay = client.post("/api/auth/refresh", json={"refresh_token": r0})
    assert replay.status_code == 401

    still_valid = client.post("/api/auth/refresh", json={"refresh_token": r1})
    assert still_valid.status_code == 200

    r1_again = client.post("/api/auth/refresh", json={"refresh_token": r1})
    assert r1_again.status_code == 401


def test_refresh_rejects_access_token_wrong_type(client):
    tokens = client.post("/api/auth/register", json=VALID_BODY).json()
    resp = client.post("/api/auth/refresh", json={"refresh_token": tokens["access_token"]})
    assert resp.status_code == 401


def test_refresh_rejects_expired_and_tampered_token(client):
    reg = client.post("/api/auth/register", json=VALID_BODY).json()

    # Store an expired refresh token's hash as the user's current token to isolate expiry rejection.
    expired = create_token("1", "refresh", expires_delta=timedelta(seconds=-10))
    with TestingSessionLocal() as session:
        user = session.scalar(select(User).where(User.username == "alice_01"))
        user.refresh_token_hash = sha256_hex(expired)
        session.commit()
    assert client.post("/api/auth/refresh", json={"refresh_token": expired}).status_code == 401

    tampered = reg["refresh_token"][:-3] + ("aaa" if reg["refresh_token"][-3:] != "aaa" else "bbb")
    assert client.post("/api/auth/refresh", json={"refresh_token": tampered}).status_code == 401
