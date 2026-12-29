from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import StudyRecord, User
from ..schemas_analytics import (
    AchievementOut,
    CalendarDayOut,
    CalendarOut,
    RecordCreate,
    RecordOut,
    SummaryOut,
    TrendPointOut,
    TrendsOut,
)

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def _today_local() -> date:
    return date.today()


def _iso(d: date | str) -> str:
    return d.isoformat() if isinstance(d, date) else str(d)


def _user_daily_totals(db: Session, user_id: int, today: date) -> dict[str, int]:
    rows = db.execute(
        select(StudyRecord.study_date, func.sum(StudyRecord.minutes))
        .where(StudyRecord.user_id == user_id, StudyRecord.study_date <= today)
        .group_by(StudyRecord.study_date)
    ).all()
    return {_iso(row_date): int(total) for row_date, total in rows if total is not None}


def _compute_streak(totals: dict[str, int], today: date) -> int:
    today_iso = today.isoformat()
    if totals.get(today_iso, 0) > 0:
        cursor = today
    else:
        cursor = today - timedelta(days=1)

    streak = 0
    while totals.get(cursor.isoformat(), 0) > 0:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def _summary_metrics(db: Session, user_id: int, today: date) -> SummaryOut:
    totals = _user_daily_totals(db, user_id, today)
    total_minutes = int(
        db.scalar(
            select(func.coalesce(func.sum(StudyRecord.minutes), 0)).where(
                StudyRecord.user_id == user_id
            )
        )
        or 0
    )
    return SummaryOut(
        total_minutes=total_minutes,
        active_days=sum(1 for m in totals.values() if m > 0),
        streak_days=_compute_streak(totals, today),
        today_minutes=totals.get(today.isoformat(), 0),
    )


@router.post("/records", response_model=RecordOut, status_code=status.HTTP_201_CREATED)
def create_record(
    payload: RecordCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudyRecord:
    today = _today_local()
    if payload.study_date is not None:
        try:
            study_date = date.fromisoformat(payload.study_date)
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid study_date")
    else:
        study_date = today

    if study_date > today:
        raise HTTPException(status_code=422, detail="study_date cannot be in the future")

    record = StudyRecord(
        user_id=current_user.id,
        study_date=study_date,
        minutes=payload.minutes,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("/summary", response_model=SummaryOut)
def get_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SummaryOut:
    return _summary_metrics(db, current_user.id, _today_local())


@router.get("/calendar", response_model=CalendarOut)
def get_calendar(
    weeks: int = Query(16, ge=4, le=26),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CalendarOut:
    today = _today_local()
    totals = _user_daily_totals(db, current_user.id, today)
    count = weeks * 7
    start_date = today - timedelta(days=count - 1)
    days = [
        CalendarDayOut(
            date=(start_date + timedelta(days=i)).isoformat(),
            minutes=totals.get((start_date + timedelta(days=i)).isoformat(), 0),
        )
        for i in range(count)
    ]
    return CalendarOut(
        start_date=start_date.isoformat(),
        end_date=today.isoformat(),
        days=days,
    )


@router.get("/trends", response_model=TrendsOut)
def get_trends(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrendsOut:
    today = _today_local()
    totals = _user_daily_totals(db, current_user.id, today)

    weekly: list[TrendPointOut] = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        weekly.append(
            TrendPointOut(label=f"{d.month}/{d.day}", minutes=totals.get(d.isoformat(), 0))
        )

    monthly: list[TrendPointOut] = []
    for i in range(4):
        end_offset = (3 - i) * 7
        window_end = today - timedelta(days=end_offset)
        window_sum = sum(
            totals.get((window_end - timedelta(days=j)).isoformat(), 0)
            for j in range(7)
        )
        monthly.append(TrendPointOut(label=f"第{i + 1}周", minutes=window_sum))

    return TrendsOut(weekly=weekly, monthly=monthly)


@router.get("/achievements", response_model=list[AchievementOut])
def get_achievements(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AchievementOut]:
    summary = _summary_metrics(db, current_user.id, _today_local())
    rules = [
        ("first-record", "初次启程", "累计学习至少 1 分钟", summary.total_minutes, 1),
        ("streak-3", "三日坚持", "连续学习达到 3 天", summary.streak_days, 3),
        ("streak-7", "七日连击", "连续学习达到 7 天", summary.streak_days, 7),
        ("minutes-600", "累计十小时", "累计学习达到 600 分钟", summary.total_minutes, 600),
        ("today-60", "今日达标", "今日学习达到 60 分钟", summary.today_minutes, 60),
        ("days-20", "勤奋常客", "活跃学习天数达到 20 天", summary.active_days, 20),
    ]
    return [
        AchievementOut(
            code=code,
            name=name,
            description=desc,
            unlocked=current >= target,
            current=current,
            target=target,
        )
        for code, name, desc, current, target in rules
    ]
