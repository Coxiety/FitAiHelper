import uuid
from datetime import date, datetime
from enum import Enum

from sqlalchemy import CheckConstraint, Date, DateTime, Enum as SAEnum, Float, ForeignKey, Index, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base

MAX_MEAL_GRAMS = 5000
SNAPSHOT_NOTE = ("ảnh chụp lúc ghi, code tính theo grams từ foods (hoặc từ label_*_100 với món từ nhãn); "
                 "NULL = không có số liệu (khác 0)")
PER_100_NOTE = "Theo nhãn, trên 100 g (hoặc 100 ml nếu label_unit = 'ml'); NULL = nhãn không in"
LABEL_UNITS = ("g", "ml")
# Số liệu trên 100 của nhãn: trường ảnh chụp → cột label_*_100 (cùng thứ tự với services.meals.SNAPSHOT_FIELDS)
LABEL_PER_100 = {
    "energy_kcal": "label_energy_kcal_100", "protein_g": "label_protein_g_100", "fat_g": "label_fat_g_100",
    "carb_g": "label_carb_g_100", "fiber_g": "label_fiber_g_100",
}
_LABEL_COLUMNS = ("label_name", "label_serving_text", "label_unit", *LABEL_PER_100.values())


class MealType(str, Enum):
    SANG = "sang"
    TRUA = "trua"
    TOI = "toi"
    PHU = "phu"


class MealLog(Base):
    """Một mục nhật ký bữa ăn: thực phẩm trong bảng foods + khối lượng phần ăn được (g), HOẶC (lát H1) sản phẩm đọc
    từ nhãn dinh dưỡng bao bì (food_id NULL, label_name + số liệu trên 100 g/ml theo nhãn).

    Giá trị dinh dưỡng là ẢNH CHỤP tại lúc ghi/sửa (không đổi khi bảng foods được nạp lại).
    """
    __tablename__ = "meal_logs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # RESTRICT: không xoá được thực phẩm đang có nhật ký tham chiếu (ingest --reset sẽ từ chối).
    # NULL = món từ nhãn dinh dưỡng (khi đó label_name bắt buộc; xem ck_meal_logs_food_or_label)
    food_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("foods.id", ondelete="RESTRICT"), nullable=True)
    custom_food_name: Mapped[str | None] = mapped_column(
        String(255), nullable=True, comment="Tên cũ (migration c5e9f1a4b208); món từ nhãn mới dùng label_name"
    )
    eaten_on: Mapped[date] = mapped_column(Date, nullable=False, comment="Ngày ăn theo giờ Việt Nam (UTC+7)")
    meal_type: Mapped[MealType] = mapped_column(
        SAEnum(MealType, name="meal_type", values_callable=lambda e: [m.value for m in e]), nullable=False
    )
    grams: Mapped[float] = mapped_column(Float, nullable=False, comment="Khối lượng phần ăn được (g)")

    # Món từ nhãn dinh dưỡng (lát H1): chỉ có khi food_id NULL. grams tính theo label_unit (g hoặc ml).
    label_name: Mapped[str | None] = mapped_column(String(200), nullable=True,
                                                   comment="Tên sản phẩm theo nhãn (chỉ món từ nhãn)")
    label_serving_text: Mapped[str | None] = mapped_column(String(80), nullable=True,
                                                           comment='Khẩu phần in trên nhãn, vd. "1 hộp 180 ml"')
    label_unit: Mapped[str | None] = mapped_column(String(2), nullable=True,
                                                   comment="Đơn vị của grams với món từ nhãn: 'g' hoặc 'ml'")
    label_energy_kcal_100: Mapped[float | None] = mapped_column(Float, nullable=True, comment=PER_100_NOTE)
    label_protein_g_100: Mapped[float | None] = mapped_column(Float, nullable=True, comment=PER_100_NOTE)
    label_fat_g_100: Mapped[float | None] = mapped_column(Float, nullable=True, comment=PER_100_NOTE)
    label_carb_g_100: Mapped[float | None] = mapped_column(Float, nullable=True, comment=PER_100_NOTE)
    label_fiber_g_100: Mapped[float | None] = mapped_column(Float, nullable=True, comment=PER_100_NOTE)

    energy_kcal: Mapped[float | None] = mapped_column(Float, nullable=True, comment=SNAPSHOT_NOTE)
    protein_g: Mapped[float | None] = mapped_column(Float, nullable=True, comment=SNAPSHOT_NOTE)
    fat_g: Mapped[float | None] = mapped_column(Float, nullable=True, comment=SNAPSHOT_NOTE)
    carb_g: Mapped[float | None] = mapped_column(Float, nullable=True, comment=SNAPSHOT_NOTE)
    fiber_g: Mapped[float | None] = mapped_column(Float, nullable=True, comment=SNAPSHOT_NOTE)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    @property
    def is_label(self) -> bool:
        """Món ghi từ nhãn dinh dưỡng (không thuộc bảng foods)."""
        return self.food_id is None

    __table_args__ = (
        CheckConstraint(f"grams > 0 AND grams <= {MAX_MEAL_GRAMS}", name="ck_meal_logs_grams_range"),
        # Giống migration 1b04275102ac
        CheckConstraint("(food_id IS NOT NULL AND label_name IS NULL) OR (food_id IS NULL AND label_name IS NOT NULL)",
                        name="ck_meal_logs_food_or_label"),
        CheckConstraint("label_name IS NULL OR (label_unit IS NOT NULL AND label_energy_kcal_100 IS NOT NULL)",
                        name="ck_meal_logs_label_required"),
        CheckConstraint("label_name IS NOT NULL OR ("
                        + " AND ".join(f"{c} IS NULL" for c in _LABEL_COLUMNS if c != "label_name") + ")",
                        name="ck_meal_logs_label_fields_only_for_label"),
        CheckConstraint("label_unit IS NULL OR label_unit IN ('g', 'ml')", name="ck_meal_logs_label_unit"),
        CheckConstraint(
            "(label_energy_kcal_100 IS NULL OR (label_energy_kcal_100 >= 0 AND label_energy_kcal_100 <= 1000)) AND "
            + " AND ".join(f"({c} IS NULL OR ({c} >= 0 AND {c} <= 100))" for c in list(LABEL_PER_100.values())[1:]),
            name="ck_meal_logs_label_values"),
        Index("ix_meal_logs_user_id_eaten_on", "user_id", "eaten_on"),
    )
