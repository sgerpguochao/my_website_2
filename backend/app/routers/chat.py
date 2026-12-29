import json
from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..db import SessionLocal, get_db
from ..deps import get_current_user
from ..models import Conversation, Message, User
from ..schemas_chat import (
    ChatStreamRequest,
    ConversationCreate,
    ConversationOut,
    MessageOut,
)
from ..services.minimax_client import (
    UpstreamStreamError,
    build_chat_messages,
    build_system_prompt,
    open_upstream_stream,
)

router = APIRouter(prefix="/api/chat", tags=["chat"])

DEFAULT_CONVERSATION_TITLE = "新对话"


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Conversation]:
    stmt = (
        select(Conversation)
        .where(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
    )
    return list(db.scalars(stmt).all())


@router.post(
    "/conversations",
    response_model=ConversationOut,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation(
    payload: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Conversation:
    title = payload.title.strip() if payload.title else ""
    conversation = Conversation(
        user_id=current_user.id,
        title=title or DEFAULT_CONVERSATION_TITLE,
    )
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation


@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=list[MessageOut],
)
def list_conversation_messages(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Message]:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    stmt = (
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    return list(db.scalars(stmt).all())


def _sse_frame(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@router.post("/stream")
async def stream_chat(
    payload: ChatStreamRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    if not config.MINIMAX_API_KEY.strip():
        raise HTTPException(status_code=503, detail="AI service is not configured")

    if payload.conversation_id is not None:
        conversation = db.get(Conversation, payload.conversation_id)
        if conversation is None or conversation.user_id != current_user.id:
            raise HTTPException(status_code=404, detail="Conversation not found")
    else:
        conversation = Conversation(
            user_id=current_user.id,
            title=payload.content[:20],
            updated_at=datetime.now(timezone.utc),
        )
        db.add(conversation)
        db.commit()
        db.refresh(conversation)

    conversation_id = conversation.id
    system_prompt = build_system_prompt(payload.learning_context)
    # Query prior 20 history messages BEFORE inserting the new user message so it is not duplicated.
    upstream_messages = build_chat_messages(db, conversation_id, payload.content, system_prompt)

    db.add(Message(conversation_id=conversation_id, role="user", content=payload.content))
    conversation.updated_at = datetime.now(timezone.utc)
    db.add(conversation)
    db.commit()

    client = httpx.AsyncClient(timeout=config.MINIMAX_TIMEOUT)
    try:
        upstream = await open_upstream_stream(client, config.MINIMAX_API_KEY, upstream_messages)
    except UpstreamStreamError:
        await client.aclose()
        raise HTTPException(status_code=502, detail="Upstream AI service unavailable")

    async def event_generator():
        try:
            yield _sse_frame({"type": "meta", "conversation_id": conversation_id})
            full_parts: list[str] = []
            async for line in upstream.aiter_lines():
                line = line.strip()
                if not line.startswith("data:"):
                    continue
                raw = line[len("data:"):].strip()
                if not raw:
                    continue
                if raw == "[DONE]":
                    break
                try:
                    chunk = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                choices = chunk.get("choices")
                if not isinstance(choices, list) or not choices:
                    continue
                delta = choices[0].get("delta") or {}
                if not isinstance(delta, dict):
                    continue
                piece = delta.get("content")
                if isinstance(piece, str) and piece:
                    full_parts.append(piece)
                    yield _sse_frame({"type": "delta", "content": piece})

            full_text = "".join(full_parts)
            message_id = None
            if full_text:
                with SessionLocal() as session:
                    assistant_msg = Message(
                        conversation_id=conversation_id,
                        role="assistant",
                        content=full_text,
                    )
                    session.add(assistant_msg)
                    conv_row = session.get(Conversation, conversation_id)
                    if conv_row is not None:
                        conv_row.updated_at = datetime.now(timezone.utc)
                        session.add(conv_row)
                    session.commit()
                    session.refresh(assistant_msg)
                    message_id = assistant_msg.id

            yield _sse_frame({"type": "done", "message_id": message_id})
            yield "data: [DONE]\n\n"
        except Exception:
            yield _sse_frame({"type": "error", "message": "Stream interrupted"})
        finally:
            await upstream.aclose()
            await client.aclose()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
