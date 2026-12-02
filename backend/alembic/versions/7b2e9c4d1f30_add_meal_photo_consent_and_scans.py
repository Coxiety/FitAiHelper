"""add user_profiles.photo_consent_at and meal_photo_scans (quét ảnh món ăn, lát G2)

Revision ID: 7b2e9c4d1f30
Revises: e4c1a8f2d905
Create Date: 2026-11-30 12:00:00.000000

- user_profiles.photo_consent_at (timestamptz, NULL): lần gần nhất người dùng đồng ý gửi ảnh bữa ăn tới nhà cung cấp
  mô hình (Google Gemini); NULL = chưa đồng ý hoặc đã rút lại.
- meal_photo_scans(user_id, scanned_on, count): CHỈ đếm số lượt quét mỗi ngày (giờ Việt Nam) để giới hạn lượt.
  KHÔNG có cột nào chứa ảnh, tên món hay kết quả nhận diện.
Không dùng migration nào của Coxiety/FitAiHelper (nối thẳng sau head của main e4c1a8f2d905).

downgrade(): xoá bảng đếm lượt và cột photo_consent_at (mất mốc đồng ý và số lượt đã dùng; không đụng nhật ký bữa
ăn hay hồ sơ khác).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '7b2e9c4d1f30'
down_revision: Union[str, None] = 'e4c1a8f2d905'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('user_profiles', sa.Column('photo_consent_at', sa.DateTime(timezone=True), nullable=True))
    op.create_table(
        'meal_photo_scans',
        sa.Column('user_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='CASCADE'),
                  primary_key=True),
        sa.Column('scanned_on', sa.Date(), primary_key=True, comment='Ngày theo giờ Việt Nam (UTC+7)'),
        sa.Column('count', sa.Integer(), nullable=False, server_default='0',
                  comment='Số lượt quét đã dùng trong ngày (chỉ đếm, không lưu ảnh)'),
        sa.CheckConstraint('count >= 0', name='ck_meal_photo_scans_count_nonneg'),
    )


def downgrade() -> None:
    op.drop_table('meal_photo_scans')
    op.drop_column('user_profiles', 'photo_consent_at')
