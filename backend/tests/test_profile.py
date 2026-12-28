from datetime import timedelta

from app.security import create_token, decode_token

REG_BODY = {"username": "alice_01", "password": "secret1234"}


def _register_tokens(client) -> dict:
    resp = client.post("/api/auth/register", json=REG_BODY)
    assert resp.status_code == 201
    return resp.json()


def test_get_profile_defaults(client):
    tokens = _register_tokens(client)
    resp = client.get("/api/profile", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert resp.status_code == 200
    data = resp.json()
    assert set(data.keys()) == {"username", "avatar_url", "streak_days", "level"}
    assert data["username"] == "alice_01"
    assert isinstance(data["avatar_url"], str) and len(data["avatar_url"]) > 0
    assert data["streak_days"] == 0
    assert data["level"] == 1


def test_profile_all_bad_credentials_return_401_not_403(client):
    tokens = _register_tokens(client)
    access_payload = decode_token(tokens["access_token"], expected_type="access")
    expired_access = create_token(
        str(access_payload["sub"]), "access", expires_delta=timedelta(seconds=-5)
    )

    bad_headers = [
        {},  # 无 Authorization 头
        {"Authorization": "Token some-value"},  # 非 Bearer scheme
        {"Authorization": f"Bearer {expired_access}"},  # 过期 Access Token
        {"Authorization": f"Bearer {tokens['refresh_token']}"},  # 携带 Refresh Token
        {"Authorization": "Bearer invalid.token.string"},  # 非法签名
    ]

    for headers in bad_headers:
        r_get = client.get("/api/profile", headers=headers)
        assert r_get.status_code == 401, f"GET expected 401 got {r_get.status_code} for {headers}"

        r_patch = client.patch(
            "/api/profile",
            json={"avatar_url": "https://example.com/new.png"},
            headers=headers,
        )
        assert r_patch.status_code == 401, f"PATCH expected 401 got {r_patch.status_code} for {headers}"


def test_patch_avatar_persists_and_protects_level_and_streak(client):
    tokens = _register_tokens(client)
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    new_url = "https://example.com/avatar.png"

    r_patch = client.patch(
        "/api/profile",
        json={"avatar_url": new_url, "level": 99, "streak_days": 888},
        headers=headers,
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["avatar_url"] == new_url

    r_get = client.get("/api/profile", headers=headers)
    assert r_get.status_code == 200
    data = r_get.json()
    assert data["avatar_url"] == new_url
    assert data["level"] == 1
    assert data["streak_days"] == 0

    # URL without path must be stored verbatim without forced trailing slash normalization.
    bare_url = "https://example.com"
    assert client.patch("/api/profile", json={"avatar_url": bare_url}, headers=headers).json()[
        "avatar_url"
    ] == bare_url


def test_patch_invalid_avatar_url_returns_422_and_keeps_original(client):
    tokens = _register_tokens(client)
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    original = client.get("/api/profile", headers=headers).json()["avatar_url"]

    for bad_url in ["javascript:alert(1)", "not-a-url", ""]:
        r_patch = client.patch("/api/profile", json={"avatar_url": bad_url}, headers=headers)
        assert r_patch.status_code == 422

    assert client.get("/api/profile", headers=headers).json()["avatar_url"] == original
