import uuid
from datetime import date

from sqlalchemy import CheckConstraint, Date, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class MealPhotoScan(Base):
    """Số lượt quét ảnh bữa ăn của một người trong một ngày (giờ Việt Nam). CHỈ đếm: không lưu ảnh hay kết quả."""
    __tablename__ = "meal_photo_scans"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    scanned_on: Mapped[date] = mapped_column(Date, primary_key=True, comment="Ngày theo giờ Việt Nam (UTC+7)")
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0",
                                       comment="Số lượt quét đã dùng trong ngày (chỉ đếm, không lưu ảnh)")

    __table_args__ = (CheckConstraint("count >= 0", name="ck_meal_photo_scans_count_nonneg"),)
