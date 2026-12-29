from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=100)


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    created_at: datetime
    updated_at: datetime


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: str
    content: str
    created_at: datetime


class GoalItem(BaseModel):
    title: str = Field(max_length=100)
    category: str = Field(default="", max_length=30)
    completed: bool = False


class LearningContext(BaseModel):
    level: int = Field(default=0, ge=0)
    streak_days: int = Field(default=0, ge=0)
    today_minutes: int = Field(default=0, ge=0)
    week_minutes: int = Field(default=0, ge=0)
    daily_goals: list[GoalItem] = Field(default_factory=list, max_length=30)
    weekly_trend_minutes: list[int] = Field(default_factory=list, max_length=14)

    @field_validator("weekly_trend_minutes")
    @classmethod
    def validate_non_negative_minutes(cls, value: list[int]) -> list[int]:
        if any(m < 0 for m in value):
            raise ValueError("weekly_trend_minutes values must be non-negative")
        return value


class ChatStreamRequest(BaseModel):
    conversation_id: int | None = None
    content: str
    learning_context: LearningContext = Field(default_factory=LearningContext)

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        stripped = value.strip()
        if not (1 <= len(stripped) <= 4000):
            raise ValueError("content must be between 1 and 4000 non-whitespace characters")
        return stripped
