"""create daily_workout_plans table

Revision ID: g2d4e6f8a1b3
Revises: f1c2d3e4a5b6
Create Date: 2026-12-07 18:50:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "g2d4e6f8a1b3"
down_revision: Union[str, Sequence[str], None] = "f1c2d3e4a5b6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "daily_workout_plans",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("plan_date", sa.Date(), nullable=False, comment="Ngày kế hoạch theo giờ Việt Nam"),
        sa.Column("focus", sa.String(length=30), nullable=False),
        sa.Column("plan_payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("clock_timestamp()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("clock_timestamp()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "plan_date", "focus", name="uq_daily_workout_plans_user_date_focus"),
    )
    op.create_index("ix_daily_workout_plans_user_id", "daily_workout_plans", ["user_id"], unique=False)
    op.create_index("ix_daily_workout_plans_user_date", "daily_workout_plans", ["user_id", "plan_date"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_daily_workout_plans_user_date", table_name="daily_workout_plans")
    op.drop_index("ix_daily_workout_plans_user_id", table_name="daily_workout_plans")
    op.drop_table("daily_workout_plans")
