"""allow custom nutrition label meals without catalog food_id

Revision ID: c5e9f1a4b208
Revises: b9e414a10e2f
Create Date: 2026-11-29 20:16:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c5e9f1a4b208"
down_revision: Union[str, Sequence[str], None] = "b9e414a10e2f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column("meal_logs", "food_id", existing_type=sa.Integer(), nullable=True)
    op.add_column("meal_logs", sa.Column("custom_food_name", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("meal_logs", "custom_food_name")
    op.alter_column("meal_logs", "food_id", existing_type=sa.Integer(), nullable=False)
