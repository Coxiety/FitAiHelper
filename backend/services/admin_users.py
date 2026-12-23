"""Danh sách người dùng cho tab "Người dùng" của trang Quản trị — CHỈ XEM, chỉ số đếm hoạt động.

- Trả email đầy đủ (quản trị viên cần nhận ra tài khoản), ngày đăng ký, ngày hoạt động gần nhất và số đếm.
  KHÔNG trả id, họ tên, mật khẩu/băm, hồ sơ sức khoẻ, activity_name, notes hay nội dung chat.
- "Hoạt động" giống services/admin_stats.py: buổi tự ghi (trained_on), ngày hoàn thành chương trình (completed_on),
  bữa ăn (eaten_on), số đo (measured_on), tin nhắn chat do người dùng gửi (created_at → ngày VN).
- Loại role=admin; tài khoản bị khoá vẫn có trong danh sách với trạng thái "locked".
- Tổng hợp trong SQL: LEFT JOIN các subquery gộp theo user_id, phân trang bằng LIMIT/OFFSET.
"""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import Integer, case, func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from models.body_metric import BodyMetric
from models.chat import ChatMessage, ChatSession
from models.meal_log import MealLog
from models.training_progress import ProgramDayCompletion, ProgramEnrollment, WorkoutLog
from models.user import User, UserRole
from services.admin_stats import MIN_GROUP, _vn_day
from services.meals import today_vn

SORTS = ("last_active", "tenure", "sessions", "created")
MAX_PAGE_SIZE = 50
DEFAULT_PAGE_SIZE = 20
ACTIVE_DAYS = 7


def _subqueries():
    last = union_all(
        select(WorkoutLog.user_id.label("user_id"), WorkoutLog.trained_on.label("day")),
        select(ProgramEnrollment.user_id, ProgramDayCompletion.completed_on)
        .join(ProgramEnrollment, ProgramEnrollment.id == ProgramDayCompletion.enrollment_id),
        select(MealLog.user_id, MealLog.eaten_on),
        select(BodyMetric.user_id, BodyMetric.measured_on),
        select(ChatSession.user_id, _vn_day(ChatMessage.created_at))
        .join(ChatSession, ChatSession.id == ChatMessage.session_id).where(ChatMessage.role == "user"),
    ).subquery("events")
    last_active = (select(last.c.user_id, func.max(last.c.day).label("last_day"))
                   .group_by(last.c.user_id).subquery("last_active"))

    logs = (select(WorkoutLog.user_id, func.count().label("n"), func.sum(WorkoutLog.duration_min).label("m"))
            .group_by(WorkoutLog.user_id).subquery("logs"))
    done = (select(ProgramEnrollment.user_id, func.count().label("n"),
                   func.sum(ProgramDayCompletion.minutes_done).label("m"))     # SUM bỏ NULL: không gán phút
            .join(ProgramEnrollment, ProgramEnrollment.id == ProgramDayCompletion.enrollment_id)
            .group_by(ProgramEnrollment.user_id).subquery("done"))
    meals = select(MealLog.user_id, func.count().label("n")).group_by(MealLog.user_id).subquery("meals")
    chats = (select(ChatSession.user_id, func.count().label("n"))
             .join(ChatMessage, ChatMessage.session_id == ChatSession.id).where(ChatMessage.role == "user")
             .group_by(ChatSession.user_id).subquery("chats"))
    return last_active, logs, done, meals, chats


def _rows_subquery(today: date):
    last_active, logs, done, meals, chats = _subqueries()
    created_on = _vn_day(User.created_at)
    last_day = last_active.c.last_day
    return (
        select(
            User.email.label("email"),
            User.created_at.label("created_at"),
            User.is_active.label("is_active"),
            created_on.label("created_on"),
            last_day.label("last_active_on"),
            # Ngày hoạt động có thể trước ngày đăng ký (ghi bù) hoặc sau hôm nay 1 ngày (bữa ăn) → kẹp về ≥ 0
            # (GREATEST bỏ qua NULL nên phải giữ NULL bằng CASE cho người chưa hoạt động)
            case((last_day.is_(None), None),
                 else_=func.greatest(0, (last_day - created_on).cast(Integer))).label("tenure_days"),
            case((last_day.is_(None), None),
                 else_=func.greatest(0, (literal(today) - last_day).cast(Integer))).label("days_since_active"),
            (func.coalesce(logs.c.n, 0) + func.coalesce(done.c.n, 0)).label("workout_sessions"),
            (func.coalesce(logs.c.m, 0) + func.coalesce(done.c.m, 0)).label("minutes_known"),
            func.coalesce(meals.c.n, 0).label("meals_logged"),
            func.coalesce(chats.c.n, 0).label("chat_messages"),
        )
        .select_from(User)
        .outerjoin(last_active, last_active.c.user_id == User.id)
        .outerjoin(logs, logs.c.user_id == User.id)
        .outerjoin(done, done.c.user_id == User.id)
        .outerjoin(meals, meals.c.user_id == User.id)
        .outerjoin(chats, chats.c.user_id == User.id)
        .where(User.role != UserRole.ADMIN)
        .subquery("rows")
    )


def _order(r, sort: str):
    by = {
        "last_active": [r.c.last_active_on.desc().nulls_last()],
        "tenure": [r.c.tenure_days.desc().nulls_last()],
        "sessions": [r.c.workout_sessions.desc()],
        "created": [],
    }[sort]
    return [*by, r.c.created_at.desc(), r.c.email.asc()]


def status_of(is_active: bool, last_active_on: date | None, today: date) -> str:
    if not is_active:
        return "locked"
    if last_active_on is None:
        return "new"
    return "active" if last_active_on >= today - timedelta(days=ACTIVE_DAYS - 1) else "inactive"


async def overview(db: AsyncSession, sort: str, page: int, page_size: int) -> dict:
    today = today_vn()
    r = _rows_subquery(today)
    total, with_activity, avg_tenure = (await db.execute(select(
        func.count(), func.count(r.c.last_active_on), func.avg(r.c.tenure_days)))).one()
    rows = (await db.execute(select(r).order_by(*_order(r, sort))
                             .limit(page_size).offset((page - 1) * page_size))).mappings().all()
    items = [{
        "email": row["email"], "created_on": row["created_on"], "last_active_on": row["last_active_on"],
        "tenure_days": row["tenure_days"], "days_since_active": row["days_since_active"],
        "workout_sessions": row["workout_sessions"], "minutes_known": int(row["minutes_known"]),
        "meals_logged": row["meals_logged"], "chat_messages": row["chat_messages"],
        "status": status_of(row["is_active"], row["last_active_on"], today),
    } for row in rows]
    return {
        "total": total, "page": page, "page_size": page_size,
        "users_total": total, "with_activity": with_activity,
        "avg_tenure_days": round(float(avg_tenure), 1) if with_activity >= MIN_GROUP and avg_tenure is not None else None,
        "items": items,
    }
