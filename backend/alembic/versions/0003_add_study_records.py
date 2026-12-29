"""add study_records table

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-29

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "study_records",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("study_date", sa.Date(), nullable=False),
        sa.Column("minutes", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_study_records_user_id", "study_records", ["user_id"], unique=False)
    op.create_index("ix_study_records_user_date", "study_records", ["user_id", "study_date"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_study_records_user_date", table_name="study_records")
    op.drop_index("ix_study_records_user_id", table_name="study_records")
    op.drop_table("study_records")
