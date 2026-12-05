"""add muscle_groups to workout_logs

Revision ID: f1c2d3e4a5b6
Revises: e8a1b4c9d210
Create Date: 2026-12-03 00:12:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "f1c2d3e4a5b6"
down_revision: Union[str, Sequence[str], None] = "e8a1b4c9d210"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "workout_logs",
        sa.Column(
            "muscle_groups",
            postgresql.ARRAY(sa.String(32)),
            nullable=False,
            server_default=sa.text("'{}'::varchar[]"),
        ),
    )


def downgrade() -> None:
    op.drop_column("workout_logs", "muscle_groups")
