"""Schemas danh sách người dùng (/admin/users/overview) — chỉ xem. Có email đầy đủ; KHÔNG có id, họ tên, mật khẩu,
hồ sơ sức khoẻ, activity_name, notes hay nội dung chat."""
from datetime import date as Date
from typing import Literal, Optional

from pydantic import BaseModel, Field

UserStatus = Literal["active", "inactive", "locked", "new"]
SortKey = Literal["last_active", "tenure", "sessions", "created"]


class UserRow(BaseModel):
    email: str
    created_on: Date = Field(description="Ngày đăng ký theo giờ Việt Nam")
    last_active_on: Optional[Date] = Field(None, description="Ngày ghi dữ liệu gần nhất; None nếu chưa hoạt động")
    tenure_days: Optional[int] = Field(None, description="Số ngày từ created_on đến last_active_on (≥ 0)")
    days_since_active: Optional[int] = None
    workout_sessions: int = Field(description="Buổi tự ghi + ngày hoàn thành chương trình")
    minutes_known: int = Field(description="Chỉ cộng phút đã ghi; không tự gán phút")
    meals_logged: int
    chat_messages: int = Field(description="Chỉ đếm tin do người dùng gửi")
    status: UserStatus = Field(description="locked: bị khoá; new: chưa hoạt động; active: hoạt động trong 7 ngày")


class UsersOverviewOut(BaseModel):
    total: int
    page: int
    page_size: int
    users_total: int = Field(description="Không tính admin; có tính tài khoản bị khoá")
    with_activity: int
    avg_tenure_days: Optional[float] = Field(None, description="Chỉ người có hoạt động; None nếu < 3 người")
    items: list[UserRow]
