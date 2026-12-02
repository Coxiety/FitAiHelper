"""Lượt quét ảnh bữa ăn mỗi ngày và đồng ý gửi ảnh (lát G2).

- Đếm lượt trong bảng meal_photo_scans (user_id, ngày giờ VN, count). CHỈ là con số: không lưu ảnh hay kết quả.
- reserve_scan tăng đếm NGUYÊN TỬ (INSERT … ON CONFLICT DO UPDATE … WHERE count < limit), nên hai yêu cầu cùng lúc
  không vượt giới hạn. Lượt được trừ TRƯỚC khi gọi mô hình (gọi lỗi vẫn tính lượt, để không bị gọi lặp vô hạn).
- Đồng ý gửi ảnh: user_profiles.photo_consent_at (mốc lần đồng ý gần nhất; NULL = chưa đồng ý / đã rút lại).
Không ghi gì về người dùng vào log.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from models.meal_photo_scan import MealPhotoScan
from models.profile import UserProfile
from services.meals import today_vn, utc_now

QUOTA_TEXT = ("Bạn đã dùng hết {limit} lượt quét ảnh hôm nay. Lượt mới được tính lại lúc 0 giờ (giờ Việt Nam); "
              "trong lúc chờ, bạn vẫn có thể tìm hoặc duyệt danh mục để ghi món.")
DISABLED_TEXT = "Chức năng quét ảnh đang tắt. Bạn vẫn có thể tìm hoặc duyệt danh mục để ghi món."


class PhotoQuotaExceeded(Exception):
    """Hết lượt quét hôm nay; `str(exc)` là câu an toàn để trả người dùng."""

    def __init__(self, limit: int) -> None:
        super().__init__(QUOTA_TEXT.format(limit=limit) if limit > 0 else DISABLED_TEXT)
        self.limit = limit


async def used_today(db: AsyncSession, user_id: uuid.UUID, day: date | None = None) -> int:
    day = day or today_vn()
    res = await db.execute(select(MealPhotoScan.count).where(MealPhotoScan.user_id == user_id,
                                                             MealPhotoScan.scanned_on == day))
    return res.scalar_one_or_none() or 0


async def reserve_scan(db: AsyncSession, user_id: uuid.UUID, limit: int, day: date | None = None) -> int:
    """Trừ một lượt của hôm nay; trả số lượt CÒN LẠI. Hết lượt (hoặc limit ≤ 0) → PhotoQuotaExceeded, không đổi gì."""
    if limit <= 0:
        raise PhotoQuotaExceeded(limit)
    day = day or today_vn()
    table = MealPhotoScan.__table__
    stmt = insert(table).values(user_id=user_id, scanned_on=day, count=1)
    stmt = stmt.on_conflict_do_update(
        index_elements=[table.c.user_id, table.c.scanned_on],
        set_={"count": table.c.count + 1},
        where=table.c.count < limit,
    ).returning(table.c.count)
    count = (await db.execute(stmt)).scalar_one_or_none()
    if count is None:
        raise PhotoQuotaExceeded(limit)
    return max(0, limit - count)


async def _profile(db: AsyncSession, user_id: uuid.UUID, create: bool) -> UserProfile | None:
    res = await db.execute(select(UserProfile).where(UserProfile.user_id == user_id))
    profile = res.scalar_one_or_none()
    if profile is None and create:
        profile = UserProfile(user_id=user_id)
        db.add(profile)
    return profile


async def get_photo_consent(db: AsyncSession, user_id: uuid.UUID) -> datetime | None:
    profile = await _profile(db, user_id, create=False)
    return profile.photo_consent_at if profile else None


async def give_photo_consent(db: AsyncSession, user_id: uuid.UUID) -> datetime:
    """Ghi mốc đồng ý (lần gần nhất). Người dùng chưa có hồ sơ → tạo hồ sơ trống."""
    profile = await _profile(db, user_id, create=True)
    profile.photo_consent_at = utc_now()
    await db.flush()
    return profile.photo_consent_at


async def revoke_photo_consent(db: AsyncSession, user_id: uuid.UUID) -> None:
    profile = await _profile(db, user_id, create=False)
    if profile is not None and profile.photo_consent_at is not None:
        profile.photo_consent_at = None
        await db.flush()
