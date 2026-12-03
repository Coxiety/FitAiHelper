"""merge medical conditions and workout logs

Revision ID: b9e414a10e2f
Revises: e4c1a8f2d905, f3b9c1a7d402
Create Date: 2026-11-28 18:32:07.486081

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b9e414a10e2f'
down_revision: Union[str, None] = ('e4c1a8f2d905', 'f3b9c1a7d402')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
