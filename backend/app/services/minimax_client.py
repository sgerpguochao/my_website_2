import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..models import Message
from ..schemas_chat import LearningContext


class UpstreamStreamError(Exception):
    """Raised when upstream MiniMax connection fails or returns non-2xx status."""


def build_system_prompt(ctx: LearningContext) -> str:
    lines = [
        "你是 StudyPal 的 AI 学习助手。请根据下面用户的学习数据、学习目标和近期学习趋势，给出具体、个性化、可执行的学习建议，适当使用 Markdown（标题、加粗、列表、代码块）使回复清晰易读。",
        "【用户学习数据】",
        f"- 用户等级: Lv.{ctx.level}",
        f"- 连续学习天数: {ctx.streak_days} 天",
        f"- 今日学习时长: {ctx.today_minutes} 分钟",
        f"- 本周学习时长: {ctx.week_minutes} 分钟",
        f"- 最近每日学习分钟趋势: {ctx.weekly_trend_minutes}",
        "- 今日目标清单:",
    ]
    if ctx.daily_goals:
        for goal in ctx.daily_goals[:30]:
            status_text = "已完成" if goal.completed else "未完成"
            lines.append(f"  - [{status_text}] {goal.title}（分类: {goal.category}）")
    else:
        lines.append("  - （暂无目标数据）")
    return "\n".join(lines)


def build_chat_messages(
    db: Session,
    conversation_id: int,
    user_content: str,
    system_prompt: str,
) -> list[dict[str, str]]:
    stmt = (
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(20)
    )
    history = list(reversed(db.scalars(stmt).all()))

    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for msg in history:
        if msg.role in ("user", "assistant"):
            messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": user_content})
    return messages


async def open_upstream_stream(
    client: httpx.AsyncClient,
    api_key: str,
    messages: list[dict[str, str]],
) -> httpx.Response:
    request = client.build_request(
        "POST",
        f"{config.MINIMAX_BASE_URL}/chat/completions",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        },
        json={
            "model": config.MINIMAX_MODEL,
            "stream": True,
            "messages": messages,
        },
    )
    try:
        upstream = await client.send(request, stream=True)
    except httpx.HTTPError as exc:
        await client.aclose()
        raise UpstreamStreamError("Upstream connection failed") from exc

    if upstream.status_code >= 300:
        await upstream.aclose()
        await client.aclose()
        raise UpstreamStreamError(f"Upstream returned {upstream.status_code}")

    return upstream
