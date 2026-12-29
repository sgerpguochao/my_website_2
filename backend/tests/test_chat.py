from datetime import datetime, timedelta, timezone

from app.models import Message, User
from app.security import create_token
from tests.conftest import TestingSessionLocal

USER_A = {"username": "alice_chat", "password": "secret1234"}
USER_B = {"username": "bob_chat", "password": "secret1234"}


def register_headers(client, body: dict) -> dict:
    resp = client.post("/api/auth/register", json=body)
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_empty_conversation_list_and_default_create(client):
    headers = register_headers(client, USER_A)
    r_empty = client.get("/api/chat/conversations", headers=headers)
    assert r_empty.status_code == 200 and r_empty.json() == []

    r_create = client.post("/api/chat/conversations", json={}, headers=headers)
    assert r_create.status_code == 201
    data = r_create.json()
    assert data["title"] == "新对话"
    assert data["id"] > 0

    r_list = client.get("/api/chat/conversations", headers=headers)
    assert r_list.status_code == 200 and len(r_list.json()) == 1
    assert r_list.json()[0]["id"] == data["id"]


def test_conversations_sorted_by_updated_at_desc(client):
    headers = register_headers(client, USER_A)
    c1 = client.post("/api/chat/conversations", json={"title": "第一"}, headers=headers).json()
    c2 = client.post("/api/chat/conversations", json={"title": "第二"}, headers=headers).json()
    with TestingSessionLocal() as session:
        from app.models import Conversation

        row1 = session.get(Conversation, c1["id"])
        row1.updated_at = datetime.now(timezone.utc) + timedelta(hours=2)
        session.commit()

    ids = [item["id"] for item in client.get("/api/chat/conversations", headers=headers).json()]
    assert ids == [c1["id"], c2["id"]]


def test_multi_user_conversations_isolated_and_title_422(client):
    ha = register_headers(client, USER_A)
    hb = register_headers(client, USER_B)

    client.post("/api/chat/conversations", json={"title": "Alice会话"}, headers=ha)
    b1 = client.post("/api/chat/conversations", json={"title": "Bob会话1"}, headers=hb).json()
    client.post("/api/chat/conversations", json={"title": "Bob会话2"}, headers=hb)

    la = client.get("/api/chat/conversations", headers=ha).json()
    lb = client.get("/api/chat/conversations", headers=hb).json()
    assert len(la) == 1 and la[0]["title"] == "Alice会话"
    assert len(lb) == 2 and all(x["id"] != la[0]["id"] for x in lb)

    assert client.post("/api/chat/conversations", json={"title": "x" * 101}, headers=ha).status_code == 422


def test_messages_history_sorted_and_empty(client):
    headers = register_headers(client, USER_A)
    conv_id = client.post("/api/chat/conversations", json={}, headers=headers).json()["id"]

    empty_resp = client.get(f"/api/chat/conversations/{conv_id}/messages", headers=headers)
    assert empty_resp.status_code == 200 and empty_resp.json() == []

    t0 = datetime(2026, 1, 1, 12, 0, 0)
    with TestingSessionLocal() as session:
        # Insert out of chronological order on purpose.
        session.add_all([
            Message(conversation_id=conv_id, role="assistant", content="第三", created_at=t0 + timedelta(seconds=20)),
            Message(conversation_id=conv_id, role="user", content="第一", created_at=t0),
            Message(conversation_id=conv_id, role="assistant", content="第二", created_at=t0 + timedelta(seconds=10)),
        ])
        session.commit()

    msgs = client.get(f"/api/chat/conversations/{conv_id}/messages", headers=headers).json()
    assert [m["content"] for m in msgs] == ["第一", "第二", "第三"]
    assert [m["role"] for m in msgs] == ["user", "assistant", "assistant"]


def test_cross_user_and_missing_conversation_404(client):
    ha = register_headers(client, USER_A)
    hb = register_headers(client, USER_B)
    bob_conv = client.post("/api/chat/conversations", json={"title": "私密"}, headers=hb).json()["id"]
    with TestingSessionLocal() as session:
        session.add(Message(conversation_id=bob_conv, role="user", content="秘密内容", created_at=datetime.now(timezone.utc)))
        session.commit()

    r_other = client.get(f"/api/chat/conversations/{bob_conv}/messages", headers=ha)
    r_missing = client.get("/api/chat/conversations/999999/messages", headers=ha)
    assert r_other.status_code == 404 and r_missing.status_code == 404
    assert "秘密内容" not in r_other.text


def test_conversation_endpoints_unauthorized_401(client):
    tokens = client.post("/api/auth/register", json=USER_A).json()
    conv_id = client.post(
        "/api/chat/conversations",
        json={},
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    ).json()["id"]

    with TestingSessionLocal() as session:
        uid = session.query(User).filter_by(username=USER_A["username"]).first().id
    expired = create_token(str(uid), "access", expires_delta=timedelta(seconds=-5))

    bad_headers = [
        {},
        {"Authorization": f"Bearer {expired}"},
        {"Authorization": f"Bearer {tokens['refresh_token']}"},
    ]
    urls = [
        ("GET", "/api/chat/conversations", None),
        ("POST", "/api/chat/conversations", {}),
        ("GET", f"/api/chat/conversations/{conv_id}/messages", None),
    ]
    for headers in bad_headers:
        for method, url, body in urls:
            resp = client.request(method, url, json=body, headers=headers)
            assert resp.status_code == 401 and resp.status_code != 403


import json as _json

import httpx
import pytest

from app import config
from app.models import Conversation


class FakeUpstream:
    def __init__(self, status_code: int, lines: list[str]):
        self.status_code = status_code
        self._lines = lines
        self.closed = False

    async def aiter_lines(self):
        for line in self._lines:
            yield line

    async def aclose(self):
        self.closed = True


def parse_sse_events(body: str):
    events = []
    done_raw = False
    for line in body.splitlines():
        if not line.startswith("data:"):
            continue
        raw = line[5:].strip()
        if raw == "[DONE]":
            done_raw = True
        else:
            events.append(_json.loads(raw))
    return events, done_raw


def test_stream_new_conversation_prompt_injection_and_persistence(client, monkeypatch):
    monkeypatch.setattr(config, "MINIMAX_API_KEY", "test-secret-key-abcdef123456")
    captured = {}

    upstream_lines = [
        ": ping",
        'data: {"choices":[{"delta":{"content":""}}]}',
        'data: {"choices":[{"delta":{"content":"重点"}}]}',
        'data: {"choices":[{"delta":{"content":"复盘"}}]}',
        "data: [DONE]",
    ]

    async def fake_send(self, request, stream=False):
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization")
        captured["json"] = _json.loads(request.content.decode("utf-8"))
        return FakeUpstream(200, upstream_lines)

    monkeypatch.setattr(httpx.AsyncClient, "send", fake_send)
    headers = register_headers(client, USER_A)

    ctx = {
        "level": 3,
        "streak_days": 12,
        "today_minutes": 120,
        "week_minutes": 680,
        "daily_goals": [{"title": "微积分错题复盘", "category": "复习", "completed": False}],
        "weekly_trend_minutes": [30, 60, 90],
    }
    content = "帮我规划本周复习重点内容，最好给出一个可执行的两周时间表"
    resp = client.post(
        "/api/chat/stream",
        json={"content": content, "learning_context": ctx},
        headers=headers,
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")
    assert "test-secret-key-abcdef123456" not in resp.text

    events, done_raw = parse_sse_events(resp.text)
    assert done_raw is True
    assert events[0]["type"] == "meta"
    conv_id = events[0]["conversation_id"]
    deltas = [e["content"] for e in events if e["type"] == "delta"]
    assert "".join(deltas) == "重点复盘"
    done_events = [e for e in events if e["type"] == "done"]
    assert len(done_events) == 1 and isinstance(done_events[0]["message_id"], int)

    with TestingSessionLocal() as session:
        msgs = session.query(Message).filter_by(conversation_id=conv_id).order_by(Message.id).all()
        assert len(msgs) == 2 and msgs[0].role == "user" and msgs[1].role == "assistant"
        assert msgs[1].content == "重点复盘"
        conv = session.get(Conversation, conv_id)
        assert conv.title == content[:20]

    assert captured["url"] == "https://api.minimaxi.com/v1/chat/completions"
    assert captured["auth"] == "Bearer test-secret-key-abcdef123456"
    assert captured["json"]["model"] == config.MINIMAX_MODEL and captured["json"]["stream"] is True
    msgs_up = captured["json"]["messages"]
    assert msgs_up[0]["role"] == "system"
    assert "12" in msgs_up[0]["content"] and "微积分错题复盘" in msgs_up[0]["content"] and "3" in msgs_up[0]["content"]
    assert msgs_up[-1] == {"role": "user", "content": content}
    # Prior history not duplicated: only system + current user message (1 user total)
    assert sum(1 for m in msgs_up if m["role"] == "user") == 1


def test_stream_existing_conversation_includes_history(client, monkeypatch):
    monkeypatch.setattr(config, "MINIMAX_API_KEY", "test-key")
    captured_bodies = []
    replies = iter(["第一次回复", "第二次回复"])

    async def fake_send(self, request, stream=False):
        body = _json.loads(request.content.decode("utf-8"))
        captured_bodies.append(body)
        text = next(replies)
        return FakeUpstream(200, [f'data: {{"choices":[{{"delta":{{"content":"{text}"}}}}]}}', "data: [DONE]"])

    monkeypatch.setattr(httpx.AsyncClient, "send", fake_send)
    headers = register_headers(client, USER_A)
    conv_id = client.post("/api/chat/conversations", json={"title": "多轮"}, headers=headers).json()["id"]

    r1 = client.post("/api/chat/stream", json={"conversation_id": conv_id, "content": "第一轮问题"}, headers=headers)
    assert r1.status_code == 200
    ev1, _ = parse_sse_events(r1.text)
    assert ev1[0]["conversation_id"] == conv_id

    r2 = client.post("/api/chat/stream", json={"conversation_id": conv_id, "content": "第二轮问题"}, headers=headers)
    assert r2.status_code == 200

    second_msgs = captured_bodies[1]["messages"]
    roles_contents = [(m["role"], m["content"]) for m in second_msgs[1:]]
    assert roles_contents == [("user", "第一轮问题"), ("assistant", "第一次回复"), ("user", "第二轮问题")]

    history = client.get(f"/api/chat/conversations/{conv_id}/messages", headers=headers).json()
    assert len(history) == 4 and history[2]["content"] == "第二轮问题" and history[-1]["content"] == "第二次回复"


def test_stream_invalid_inputs_422_without_calling_upstream(client, monkeypatch):
    monkeypatch.setattr(config, "MINIMAX_API_KEY", "test-key")
    calls = []

    async def fake_send(self, request, stream=False):
        calls.append(request)
        return FakeUpstream(200, [])

    monkeypatch.setattr(httpx.AsyncClient, "send", fake_send)
    headers = register_headers(client, USER_A)
    for bad in ["   ", ""]:
        assert client.post("/api/chat/stream", json={"content": bad}, headers=headers).status_code == 422
    assert client.post("/api/chat/stream", json={"content": "x" * 4001}, headers=headers).status_code == 422
    assert len(calls) == 0

    with TestingSessionLocal() as session:
        assert session.query(Message).count() == 0


def test_stream_missing_key_503_and_upstream_errors_502(client, monkeypatch):
    headers = register_headers(client, USER_A)
    monkeypatch.setattr(config, "MINIMAX_API_KEY", "   ")
    r503 = client.post("/api/chat/stream", json={"content": "你好"}, headers=headers)
    assert r503.status_code == 503
    assert "test" not in r503.json()["detail"].lower() or "not configured" in r503.json()["detail"]

    async def fake_500(self, request, stream=False):
        return FakeUpstream(500, ["upstream error with secret body"])

    monkeypatch.setattr(config, "MINIMAX_API_KEY", "super-secret-key-999")
    monkeypatch.setattr(httpx.AsyncClient, "send", fake_500)
    r500 = client.post("/api/chat/stream", json={"content": "你好"}, headers=headers)
    assert r500.status_code == 502
    assert "super-secret-key-999" not in r500.text and "secret body" not in r500.text

    async def fake_conn_err(self, request, stream=False):
        raise httpx.ConnectError("connection refused")

    monkeypatch.setattr(httpx.AsyncClient, "send", fake_conn_err)
    r_conn = client.post("/api/chat/stream", json={"content": "你好"}, headers=headers)
    assert r_conn.status_code == 502

    with TestingSessionLocal() as session:
        # 3 user messages were persisted before upstream handshake; 0 assistant rows saved.
        assert session.query(Message).filter_by(role="assistant").count() == 0


def test_stream_unauthorized_401_and_cross_user_404(client, monkeypatch):
    monkeypatch.setattr(config, "MINIMAX_API_KEY", "test-key")
    hb = register_headers(client, USER_B)
    bob_conv = client.post("/api/chat/conversations", json={}, headers=hb).json()["id"]

    assert client.post("/api/chat/stream", json={"content": "hi"}).status_code == 401
    tokens_a = client.post("/api/auth/register", json=USER_A).json()
    r_refresh = client.post(
        "/api/chat/stream",
        json={"content": "hi"},
        headers={"Authorization": f"Bearer {tokens_a['refresh_token']}"},
    )
    assert r_refresh.status_code == 401

    ha = {"Authorization": f"Bearer {tokens_a['access_token']}"}
    assert client.post("/api/chat/stream", json={"conversation_id": bob_conv, "content": "hi"}, headers=ha).status_code == 404
    assert client.post("/api/chat/stream", json={"conversation_id": 99999, "content": "hi"}, headers=ha).status_code == 404
