"""Idempotent demo seed script for study_records.

Usage (from backend/): python seed_study_records.py
Only inserts demo records for users that currently have zero rows in study_records.
"""

import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

# Ensure `app` package imports work when executed as a script from any cwd.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.models import StudyRecord, User  # noqa: E402


def seed_study_records(
    session_factory: sessionmaker[Session] | type[Session] | None = None,
    today: date | None = None,
) -> dict[int, int]:
    factory = session_factory or SessionLocal
    ref_date = today or date.today()
    summary: dict[int, int] = {}

    with factory() as session:
        users = session.scalars(select(User).order_by(User.id)).all()
        for user in users:
            existing_count = session.scalar(
                select(func.count(StudyRecord.id)).where(StudyRecord.user_id == user.id)
            ) or 0
            if existing_count > 0:
                summary[user.id] = 0
                continue

            rng = random.Random(1000 + user.id)
            records: list[StudyRecord] = []
            # Ensure the last 3 days are active for a visible streak.
            base_minutes = {0: 45, 1: 60, 2: 30}
            for days_ago in range(35):
                if days_ago in base_minutes:
                    minutes = base_minutes[days_ago]
                else:
                    if rng.random() >= 0.65:
                        continue
                    minutes = rng.randint(20, 120)
                records.append(
                    StudyRecord(
                        user_id=user.id,
                        study_date=ref_date - timedelta(days=days_ago),
                        minutes=minutes,
                        created_at=datetime.now(timezone.utc),
                    )
                )
            session.add_all(records)
            summary[user.id] = len(records)
        session.commit()

    return summary


if __name__ == "__main__":
    result = seed_study_records()
    for user_id, inserted in result.items():
        print(f"user_id={user_id}: inserted {inserted} records")
