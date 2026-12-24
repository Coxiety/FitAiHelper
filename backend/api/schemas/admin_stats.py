"""Schemas thống kê tổng quan (/admin/stats/overview). Chỉ có số, ngày và tên công khai (enum category, tên chương
trình, tên thực phẩm trong danh mục). KHÔNG có id, email, tên người dùng hay nội dung do người dùng nhập."""
from datetime import date as Date
from typing import Optional

from pydantic import BaseModel, Field


class TopItem(BaseModel):
    name: str = Field(description='Tên công khai; "Khác" = gộp các mục có < 3 người hoặc ngoài top 5')
    count: int


class UsersDay(BaseModel):
    date: Date
    new: int


class UsersStats(BaseModel):
    total: int = Field(description="Không tính admin và tài khoản bị khoá")
    excluded_admin: int
    excluded_locked: int = Field(description="Tài khoản không phải admin đang bị khoá")
    new: int = Field(description="Tạo trong cửa sổ (ngày giờ VN), chỉ người dùng được tính")
    active_7d: int = Field(description="Có ≥ 1 lần ghi dữ liệu trong 7 ngày gần nhất (không phải lần đăng nhập)")
    active_30d: int
    series: list[UsersDay]


class Enrollments(BaseModel):
    active: int
    completed: int
    abandoned: int
    completion_pct: Optional[float] = Field(None, description="completed / (completed + abandoned), toàn thời gian")


class TrainingDay(BaseModel):
    date: Date
    sessions: int
    minutes: int = Field(description="Chỉ phút đã biết")


class TrainingStats(BaseModel):
    sessions: int = Field(description="Buổi tự ghi + ngày hoàn thành chương trình")
    minutes_known: int
    sessions_without_minutes: int
    avg_min_per_session: Optional[float] = Field(None, description="Trên các buổi có phút")
    avg_sessions_per_user_week: Optional[float] = Field(None, description="None nếu < 3 người có buổi tập")
    users_with_session: int
    enrollments: Enrollments
    by_category: list[TopItem]
    top_programs: list[TopItem]
    series: list[TrainingDay]


class NutritionDay(BaseModel):
    date: Date
    meals: int


class NutritionStats(BaseModel):
    meals: int
    users_logging: int
    top_foods: list[TopItem] = Field(description="Chỉ món trong danh mục thực phẩm; bỏ món tự nhập / từ nhãn")
    series: list[NutritionDay]


class SystemStats(BaseModel):
    foods: int
    documents_indexed: int
    documents_total: int
    chat_sessions: int = Field(description="Phiên tạo trong cửa sổ, toàn hệ thống (khớp tab Hội thoại)")
    chat_messages: int


class OverviewOut(BaseModel):
    days: int
    start: Date
    end: Date
    users: UsersStats
    training: TrainingStats
    nutrition: NutritionStats
    system: SystemStats
