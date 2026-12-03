"""merge c5e9f1a4b208 and duytanjr 1b04275102ac (photo consent + label meals)

Revision ID: d4e8f2a1b309
Revises: c5e9f1a4b208, 1b04275102ac
Create Date: 2026-12-02 23:12:00.000000
"""
from typing import Sequence, Union


revision: str = "d4e8f2a1b309"
down_revision: Union[str, Sequence[str], None] = ("c5e9f1a4b208", "1b04275102ac")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
