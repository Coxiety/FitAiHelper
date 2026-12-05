"""add available_equipment to user_profiles

Revision ID: e8a1b4c9d210
Revises: d4e8f2a1b309
Create Date: 2026-12-02 23:50:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "e8a1b4c9d210"
down_revision: Union[str, Sequence[str], None] = "d4e8f2a1b309"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "user_profiles",
        sa.Column(
            "available_equipment",
            postgresql.ARRAY(sa.String(40)),
            nullable=False,
            server_default=sa.text("'{}'::varchar[]"),
        ),
    )


def downgrade() -> None:
    op.drop_column("user_profiles", "available_equipment")
