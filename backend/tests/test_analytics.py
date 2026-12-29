from datetime import date, timedelta

import pytest

from app.models import Message, StudyRecord, User
from seed_study_records import seed_study_records
from tests.conftest import TestingSessionLocal

FIXED_TODAY = date(2026, 12, 29)
UA = {"username": "ana_alice", "password": "secret1234"}
UB = {"username": "ana_bob", "password": "secret1234"}


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    monkeypatch.setattr("app.routers.analytics._today_local", lambda: FIXED_TODAY)


def auth_h(client, body: dict) -> dict:
    r = client.post("/api/auth/register", json=body)
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_seed_idempotent_and_skips_existing_users(client):
    headers_a = auth_h(client, UA)
    auth_h(client, UB)

    # Give user B 3 pre-existing records so seed must skip user B entirely.
    for mins in (10, 20, 30):
        assert client.post("/api/analytics/records", json={"minutes": mins}, headers=headers_b_client(client)).status_code == 201

    first = seed_study_records(session_factory=TestingSessionLocal, today=FIXED_TODAY)
    assert len(first) == 2
    b_inserted = [uid for uid, cnt in first.items() if cnt == 0]
    assert len(b_inserted) == 1 and first[b_inserted[0]] == 0

    def snapshot():
        with TestingSessionLocal() as s:
            rows = s.query(StudyRecord).all()
            return sorted((r.user_id, r.study_date.isoformat(), r.minutes) for r in rows)

    snap1 = snapshot()
    seed_study_records(session_factory=TestingSessionLocal, today=FIXED_TODAY)
    snap2 = snapshot()
    assert snap1 == snap2
    assert headers_a["Authorization"]


def headers_b_client(client) -> dict:
    r = client.post("/api/auth/login", json=UB)
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_record_create_and_validation_errors(client):
    h = auth_h(client, UA)
    r_ok = client.post("/api/analytics/records", json={"minutes": 45}, headers=h)
    assert r_ok.status_code == 201
    assert r_ok.json()["study_date"] == "2026-12-29" and r_ok.json()["minutes"] == 45

    r_past = client.post("/api/analytics/records", json={"minutes": 30, "study_date": "2026-12-20"}, headers=h)
    assert r_past.status_code == 201

    for bad in [
        {"minutes": 0}, {"minutes": -5}, {"minutes": 1441},
        {"minutes": 30, "study_date": "2026-12-30"},
        {"minutes": 30, "study_date": "2026-02-30"},
        {"minutes": 30, "study_date": "29/12/2026"},
    ]:
        assert client.post("/api/analytics/records", json=bad, headers=h).status_code == 422

    assert client.post("/api/analytics/records", json={"minutes": 20}).status_code == 401

    with TestingSessionLocal() as s:
        assert s.query(StudyRecord).count() == 2


def test_summary_isolation_streak_and_edge_cases(client):
    ha = auth_h(client, UA)
    hb = auth_h(client, UB)

    client.post("/api/analytics/records", json={"minutes": 40}, headers=ha)
    client.post("/api/analytics/records", json={"minutes": 30, "study_date": "2026-12-28"}, headers=ha)
    client.post("/api/analytics/records", json={"minutes": 20, "study_date": "2026-12-27"}, headers=ha)
    client.post("/api/analytics/records", json={"minutes": 500}, headers=hb)

    s = client.get("/api/analytics/summary", headers=ha).json()
    assert s == {"total_minutes": 90, "active_days": 3, "streak_days": 3, "today_minutes": 40}

    hc = auth_h(client, {"username": "idle_user", "password": "secret1234"})
    client.post("/api/analytics/records", json={"minutes": 30, "study_date": "2026-12-27"}, headers=hc)
    idle_s = client.get("/api/analytics/summary", headers=hc).json()
    assert idle_s["streak_days"] == 0 and idle_s["total_minutes"] == 30

    hn = auth_h(client, {"username": "newbie_u", "password": "secret1234"})
    new_s = client.get("/api/analytics/summary", headers=hn).json()
    assert new_s == {"total_minutes": 0, "active_days": 0, "streak_days": 0, "today_minutes": 0}


def test_calendar_contiguous_zero_fill_and_bounds(client):
    h = auth_h(client, UA)
    client.post("/api/analytics/records", json={"minutes": 50}, headers=h)
    client.post("/api/analytics/records", json={"minutes": 20, "study_date": "2026-12-26"}, headers=h)

    resp = client.get("/api/analytics/calendar?weeks=4", headers=h)
    assert resp.status_code == 200
    data = resp.json()
    days = data["days"]
    assert len(days) == 28 and data["end_date"] == "2026-12-29"
    dates = [d["date"] for d in days]
    expected = [(FIXED_TODAY - timedelta(days=27 - i)).isoformat() for i in range(28)]
    assert dates == expected
    assert days[-1]["minutes"] == 50 and days[-4]["minutes"] == 20
    assert all(d["minutes"] == 0 for i, d in enumerate(days) if i not in (27, 24))

    assert client.get("/api/analytics/calendar?weeks=1", headers=h).status_code == 422
    assert client.get("/api/analytics/calendar?weeks=52", headers=h).status_code == 422


def test_trends_shapes_and_values(client):
    h = auth_h(client, UA)
    client.post("/api/analytics/records", json={"minutes": 30}, headers=h)
    client.post("/api/analytics/records", json={"minutes": 20, "study_date": "2026-12-28"}, headers=h)
    client.post("/api/analytics/records", json={"minutes": 10, "study_date": "2026-12-23"}, headers=h)

    t = client.get("/api/analytics/trends", headers=h).json()
    assert len(t["weekly"]) == 7 and len(t["monthly"]) == 4
    assert t["weekly"][-1]["minutes"] == 30 and t["weekly"][-2]["minutes"] == 20 and t["weekly"][0]["minutes"] == 10
    assert t["monthly"][-1]["minutes"] == 60 and t["monthly"][0]["minutes"] == 0
    assert all(p["minutes"] >= 0 for p in t["monthly"])


def test_achievements_rules_and_unauth(client):
    assert client.get("/api/analytics/achievements").status_code == 401
    h = auth_h(client, UA)
    # Create 21 active days including today with total >= 650 minutes and today >= 60.
    client.post("/api/analytics/records", json={"minutes": 100}, headers=h)
    for i in range(1, 21):
        d = (FIXED_TODAY - timedelta(days=i)).isoformat()
        client.post("/api/analytics/records", json={"minutes": 30, "study_date": d}, headers=h)
    # total = 100 + 20*30 = 700, streak = 21, today = 100, active_days = 21
    items = client.get("/api/analytics/achievements", headers=h).json()
    assert len(items) == 6
    assert [i["code"] for i in items] == [
        "first-record", "streak-3", "streak-7", "minutes-600", "today-60", "days-20",
    ]
    assert all(i["unlocked"] is True and i["current"] >= i["target"] for i in items)

    h2 = auth_h(client, UB)
    client.post("/api/analytics/records", json={"minutes": 30}, headers=h2)
    partial = client.get("/api/analytics/achievements", headers=h2).json()
    unlocked_codes = [i["code"] for i in partial if i["unlocked"]]
    assert unlocked_codes == ["first-record"]
    for item in partial[1:]:
        assert item["current"] < item["target"] and item["unlocked"] is False
