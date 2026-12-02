"""meal_logs: món ghi từ nhãn dinh dưỡng bao bì (không thuộc bảng foods), lát H1

Revision ID: 1b04275102ac
Revises: 7b2e9c4d1f30
Create Date: 2026-12-01 12:00:00.000000

- food_id cho phép NULL: món từ nhãn không có mục trong bảng foods.
- label_name, label_serving_text, label_unit ('g' | 'ml'): tên sản phẩm, khẩu phần in trên nhãn, đơn vị lượng ăn.
- label_<chất>_100: số liệu trên 100 g (hoặc 100 ml) theo nhãn, người dùng đã xem và sửa. Server tính ảnh chụp dinh
  dưỡng của phần ăn (energy_kcal...) từ các cột này theo grams, kể cả khi sửa số gam.
- Ràng buộc: mỗi dòng HOẶC có food_id HOẶC có label_name (đúng một); dòng từ nhãn bắt buộc có label_unit và
  label_energy_kcal_100; các cột label_* chỉ có ở dòng từ nhãn; khoảng giá trị (kcal 0–1000, chất 0–100 g trên 100).
- Không thêm index: mọi truy vấn vẫn theo (user_id, eaten_on), đã có ix_meal_logs_user_id_eaten_on.
Không dùng migration nào của Coxiety/FitAiHelper (c5e9f1a4b208 của họ nối sau b9e414a10e2f, không có ở đây).

downgrade(): TỪ CHỐI khi còn dòng từ nhãn (food_id IS NULL), không tự xoá nhật ký của người dùng. Khi không còn:
bỏ ràng buộc, bỏ cột label_*, food_id trở lại NOT NULL.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '1b04275102ac'
down_revision: Union[str, None] = '7b2e9c4d1f30'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

LABEL_VALUE_COLUMNS = ("label_energy_kcal_100", "label_protein_g_100", "label_fat_g_100", "label_carb_g_100",
                       "label_fiber_g_100")
LABEL_COLUMNS = ("label_name", "label_serving_text", "label_unit", *LABEL_VALUE_COLUMNS)
PER_100_NOTE = "Theo nhãn, trên 100 g (hoặc 100 ml nếu label_unit = 'ml'); NULL = nhãn không in"

CHECKS = {
    "ck_meal_logs_food_or_label":
        "(food_id IS NOT NULL AND label_name IS NULL) OR (food_id IS NULL AND label_name IS NOT NULL)",
    "ck_meal_logs_label_required":
        "label_name IS NULL OR (label_unit IS NOT NULL AND label_energy_kcal_100 IS NOT NULL)",
    "ck_meal_logs_label_fields_only_for_label":
        "label_name IS NOT NULL OR (" + " AND ".join(f"{c} IS NULL" for c in LABEL_COLUMNS if c != "label_name") + ")",
    "ck_meal_logs_label_unit": "label_unit IS NULL OR label_unit IN ('g', 'ml')",
    "ck_meal_logs_label_values":
        "(label_energy_kcal_100 IS NULL OR (label_energy_kcal_100 >= 0 AND label_energy_kcal_100 <= 1000)) AND "
        + " AND ".join(f"({c} IS NULL OR ({c} >= 0 AND {c} <= 100))" for c in LABEL_VALUE_COLUMNS[1:]),
}


def upgrade() -> None:
    op.alter_column('meal_logs', 'food_id', existing_type=sa.Integer(), nullable=True)
    op.add_column('meal_logs', sa.Column('label_name', sa.String(200), nullable=True,
                                         comment='Tên sản phẩm theo nhãn (chỉ món từ nhãn)'))
    op.add_column('meal_logs', sa.Column('label_serving_text', sa.String(80), nullable=True,
                                         comment='Khẩu phần in trên nhãn, vd. "1 hộp 180 ml"'))
    op.add_column('meal_logs', sa.Column('label_unit', sa.String(2), nullable=True,
                                         comment="Đơn vị của grams với món từ nhãn: 'g' hoặc 'ml'"))
    for col in LABEL_VALUE_COLUMNS:
        op.add_column('meal_logs', sa.Column(col, sa.Float(), nullable=True, comment=PER_100_NOTE))
    for name, condition in CHECKS.items():
        op.create_check_constraint(name, 'meal_logs', condition)


def downgrade() -> None:
    label_rows = op.get_bind().execute(sa.text("SELECT count(*) FROM meal_logs WHERE food_id IS NULL")).scalar()
    if label_rows:
        raise RuntimeError(
            f"Không downgrade được: còn {label_rows} mục nhật ký ghi từ nhãn dinh dưỡng (food_id IS NULL). "
            "Xoá hoặc chuyển các mục đó trước; migration không tự xoá nhật ký của người dùng.")
    for name in CHECKS:
        op.drop_constraint(name, 'meal_logs', type_='check')
    for col in reversed(LABEL_COLUMNS):
        op.drop_column('meal_logs', col)
    op.alter_column('meal_logs', 'food_id', existing_type=sa.Integer(), nullable=False)
