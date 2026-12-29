import re
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class RecordCreate(BaseModel):
    minutes: int = Field(ge=1, le=1440)
    study_date: str | None = None

    @field_validator("study_date")
    @classmethod
    def validate_date_format(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not _DATE_RE.match(value):
            raise ValueError("study_date must use YYYY-MM-DD format")
        try:
            date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("study_date is not a valid calendar date") from exc
        return value


class RecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    study_date: date
    minutes: int


class SummaryOut(BaseModel):
    total_minutes: int
    active_days: int
    streak_days: int
    today_minutes: int


class CalendarDayOut(BaseModel):
    date: str
    minutes: int


class CalendarOut(BaseModel):
    start_date: str
    end_date: str
    days: list[CalendarDayOut]


class TrendPointOut(BaseModel):
    label: str
    minutes: int


class TrendsOut(BaseModel):
    weekly: list[TrendPointOut]
    monthly: list[TrendPointOut]


class AchievementOut(BaseModel):
    code: str
    name: str
    description: str
    unlocked: bool
    current: int
    target: int
