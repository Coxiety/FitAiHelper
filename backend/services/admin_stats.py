"""Thống kê tổng quan cho trang Quản trị (tab "Tổng quan") — CHỈ số tổng hợp, không danh tính.

Quy ước:
- Cửa sổ `days` (7/30/90) kết thúc hôm nay theo giờ Việt Nam. Cột Date (trained_on, completed_on, eaten_on,
  measured_on) đã là ngày VN, dùng thẳng; cột timestamptz đổi sang ngày VN bằng VN_OFFSET (+7 giờ) như tab Hội thoại.
- "Người dùng tính" = role ≠ admin và is_active = true. Mọi số liệu theo người dùng (người dùng mới, hoạt động,
  tập luyện, dinh dưỡng) chỉ tính nhóm này. Riêng số phiên/tin nhắn chat ở phần Hệ thống tính toàn hệ thống,
  khớp với tab Hội thoại.
- "Hoạt động" (7/30 ngày gần nhất, không phụ thuộc `days`) = có ≥ 1 lần ghi dữ liệu: buổi tập tự ghi, ngày hoàn thành
  chương trình, bữa ăn, số đo cơ thể, tin nhắn chat của người dùng. Không có cột đăng nhập gần nhất.
- Phút tập: chỉ cộng phút đã biết; KHÔNG tự gán phút cho ngày chương trình có minutes_done NULL.
- Top-N chỉ lấy tên công khai (enum category, tên chương trình, foods.name_vi). Mục có < MIN_GROUP người khác nhau
  bị gộp vào dòng "Khác". Không dùng activity_name, notes, custom_food_name, label_name.
- Mỗi nhóm số liệu là một câu COUNT/SUM/GROUP BY trong SQL; không tải từng dòng về Python.
"""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import Date, cast, func, select, union, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from models.body_metric import BodyMetric
from models.chat import ChatMessage, ChatSession
from models.food import Food
from models.knowledge_document import DocumentStatus, KnowledgeDocument
from models.meal_log import MealLog
from models.training import TrainingProgram
from models.training_progress import EnrollmentStatus, ProgramDayCompletion, ProgramEnrollment, WorkoutLog
from models.user import User, UserRole
from services.conversations import STATS_DAYS, vn_day_start  # noqa: F401 — STATS_DAYS dùng ở router
from services.meals import VN_OFFSET, today_vn

MIN_GROUP = 3
TOP_N = 5
OTHER_LABEL = "Khác"
ACTIVE_WINDOWS = (7, 30)


# ── Hàm thuần ────────────────────────────────────────────────────────────────
def _ratio(num: float, den: float, digits: int = 1) -> float | None:
    return round(num / den, digits) if den else None


def window(days: int, end: date | None = None) -> tuple[date, date]:
    end = end or today_vn()
    return end - timedelta(days=days - 1), end


def top_with_other(rows: list[tuple[str, int, int]]) -> list[dict]:
    """rows = (tên, số lượt, số người khác nhau). Giữ tối đa TOP_N mục có ≥ MIN_GROUP người, còn lại gộp "Khác"."""
    ordered = sorted(rows, key=lambda r: (-r[1], str(r[0])))
    kept = [r for r in ordered if r[2] >= MIN_GROUP][:TOP_N]
    kept_names = {r[0] for r in kept}
    other = sum(r[1] for r in ordered if r[0] not in kept_names)
    out = [{"name": str(r[0]), "count": int(r[1])} for r in kept]
    if other:
        out.append({"name": OTHER_LABEL, "count": int(other)})
    return out


def fill_series(start: date, end: date, values: dict[date, dict], zero: dict) -> list[dict]:
    return [{"date": d, **values.get(d, zero)} for d in (start + timedelta(days=i) for i in range((end - start).days + 1))]


# ── Biểu thức SQL dùng chung ─────────────────────────────────────────────────
def _vn_day(col):
    """Ngày VN của cột timestamptz: (giờ UTC + 7 tiếng)::date — không phụ thuộc timezone của phiên Postgres."""
    return cast(func.timezone("UTC", col) + VN_OFFSET, Date)


def _in_ts_window(col, start: date, end: date):
    return (col >= vn_day_start(start)) & (col < vn_day_start(end + timedelta(days=1)))


def _counted_users():
    """Người dùng được tính: không phải admin, không bị khoá."""
    return select(User.id).where(User.role != UserRole.ADMIN, User.is_active.is_(True))


def _sessions_subquery(start: date, end: date):
    """Mỗi dòng là một buổi tập: (user_id, ngày, phút hoặc NULL). Buổi tự ghi + ngày hoàn thành chương trình."""
    counted = _counted_users()
    logs = select(WorkoutLog.user_id.label("user_id"), WorkoutLog.trained_on.label("day"),
                  WorkoutLog.duration_min.label("minutes")).where(
        WorkoutLog.trained_on.between(start, end), WorkoutLog.user_id.in_(counted))
    done = (select(ProgramEnrollment.user_id.label("user_id"), ProgramDayCompletion.completed_on.label("day"),
                   ProgramDayCompletion.minutes_done.label("minutes"))
            .join(ProgramEnrollment, ProgramEnrollment.id == ProgramDayCompletion.enrollment_id)
            .where(ProgramDayCompletion.completed_on.between(start, end), ProgramEnrollment.user_id.in_(counted)))
    return union_all(logs, done).subquery("sessions")


# ── Từng nhóm số liệu ────────────────────────────────────────────────────────
async def _active_users(db: AsyncSession, start: date, end: date) -> int:
    counted = _counted_users()
    sources = union(
        select(WorkoutLog.user_id.label("uid")).where(WorkoutLog.trained_on.between(start, end)),
        select(ProgramEnrollment.user_id).join(ProgramDayCompletion,
                                               ProgramDayCompletion.enrollment_id == ProgramEnrollment.id)
        .where(ProgramDayCompletion.completed_on.between(start, end)),
        select(MealLog.user_id).where(MealLog.eaten_on.between(start, end)),
        select(BodyMetric.user_id).where(BodyMetric.measured_on.between(start, end)),
        select(ChatSession.user_id).join(ChatMessage, ChatMessage.session_id == ChatSession.id)
        .where(ChatMessage.role == "user", _in_ts_window(ChatMessage.created_at, start, end)),
    ).subquery("active")
    return (await db.execute(select(func.count()).select_from(sources).where(sources.c.uid.in_(counted)))).scalar_one()


async def users_stats(db: AsyncSession, start: date, end: date) -> dict:
    is_admin = User.role == UserRole.ADMIN
    counted = (~is_admin) & User.is_active.is_(True)
    new_cond = counted & _in_ts_window(User.created_at, start, end)
    row = (await db.execute(select(
        func.count().filter(counted),
        func.count().filter(is_admin),
        func.count().filter((~is_admin) & User.is_active.is_(False)),
        func.count().filter(new_cond),
    ))).one()
    day = _vn_day(User.created_at)
    per_day = {d: {"new": n} for d, n in (await db.execute(
        select(day, func.count()).where(new_cond).group_by(day))).all()}
    today = end
    active = {}
    for n in ACTIVE_WINDOWS:
        a_start, _ = window(n, today)
        active[n] = await _active_users(db, a_start, today)
    return {"total": row[0], "excluded_admin": row[1], "excluded_locked": row[2], "new": row[3],
            "active_7d": active[7], "active_30d": active[30],
            "series": fill_series(start, end, per_day, {"new": 0})}


async def training_stats(db: AsyncSession, start: date, end: date, days: int) -> dict:
    s = _sessions_subquery(start, end)
    sessions, minutes_known, with_minutes, users = (await db.execute(select(
        func.count(), func.coalesce(func.sum(s.c.minutes), 0), func.count(s.c.minutes),
        func.count(func.distinct(s.c.user_id))).select_from(s))).one()
    per_day = {d: {"sessions": n, "minutes": int(m)} for d, n, m in (await db.execute(
        select(s.c.day, func.count(), func.coalesce(func.sum(s.c.minutes), 0)).group_by(s.c.day))).all()}

    counted = _counted_users()
    status_rows = dict((await db.execute(select(ProgramEnrollment.status, func.count())
                                         .where(ProgramEnrollment.user_id.in_(counted))
                                         .group_by(ProgramEnrollment.status))).all())
    completed = status_rows.get(EnrollmentStatus.COMPLETED, 0)
    abandoned = status_rows.get(EnrollmentStatus.ABANDONED, 0)

    by_category = (await db.execute(
        select(WorkoutLog.category, func.count(), func.count(func.distinct(WorkoutLog.user_id)))
        .where(WorkoutLog.trained_on.between(start, end), WorkoutLog.user_id.in_(counted))
        .group_by(WorkoutLog.category))).all()
    programs = (await db.execute(
        select(TrainingProgram.title, func.count(), func.count(func.distinct(ProgramEnrollment.user_id)))
        .select_from(ProgramDayCompletion)
        .join(ProgramEnrollment, ProgramEnrollment.id == ProgramDayCompletion.enrollment_id)
        .join(TrainingProgram, TrainingProgram.id == ProgramEnrollment.program_id)
        .where(ProgramDayCompletion.completed_on.between(start, end), ProgramEnrollment.user_id.in_(counted))
        .group_by(TrainingProgram.id, TrainingProgram.title))).all()

    return {
        "sessions": sessions, "minutes_known": int(minutes_known), "sessions_without_minutes": sessions - with_minutes,
        "avg_min_per_session": _ratio(minutes_known, with_minutes),
        "avg_sessions_per_user_week": (round(sessions / users / (days / 7), 2) if users >= MIN_GROUP else None),
        "users_with_session": users,
        "enrollments": {"active": status_rows.get(EnrollmentStatus.ACTIVE, 0), "completed": completed,
                        "abandoned": abandoned, "completion_pct": _ratio(100 * completed, completed + abandoned)},
        "by_category": top_with_other([(c.value if hasattr(c, "value") else c, n, u) for c, n, u in by_category]),
        "top_programs": top_with_other([tuple(r) for r in programs]),
        "series": fill_series(start, end, per_day, {"sessions": 0, "minutes": 0}),
    }


async def nutrition_stats(db: AsyncSession, start: date, end: date) -> dict:
    cond = MealLog.eaten_on.between(start, end) & MealLog.user_id.in_(_counted_users())
    meals, users = (await db.execute(select(func.count(), func.count(func.distinct(MealLog.user_id))).where(cond))).one()
    per_day = {d: {"meals": n} for d, n in (await db.execute(
        select(MealLog.eaten_on, func.count()).where(cond).group_by(MealLog.eaten_on))).all()}
    foods = (await db.execute(
        select(Food.name_vi, func.count(), func.count(func.distinct(MealLog.user_id)))
        .join(Food, Food.id == MealLog.food_id).where(cond).group_by(Food.id, Food.name_vi))).all()
    return {"meals": meals, "users_logging": users, "top_foods": top_with_other([tuple(r) for r in foods]),
            "series": fill_series(start, end, per_day, {"meals": 0})}


async def system_stats(db: AsyncSession, start: date, end: date) -> dict:
    foods = (await db.execute(select(func.count()).select_from(Food))).scalar_one()
    docs_total, docs_indexed = (await db.execute(select(
        func.count(), func.count().filter(KnowledgeDocument.status == DocumentStatus.INDEXED)
    ).select_from(KnowledgeDocument))).one()
    # Giống tab Hội thoại: phiên tạo trong cửa sổ và toàn bộ tin nhắn của các phiên đó, toàn hệ thống
    in_window = _in_ts_window(ChatSession.created_at, start, end)
    chat_sessions = (await db.execute(select(func.count()).select_from(ChatSession).where(in_window))).scalar_one()
    chat_messages = (await db.execute(select(func.count()).select_from(ChatMessage)
                                      .join(ChatSession, ChatSession.id == ChatMessage.session_id)
                                      .where(in_window))).scalar_one()
    return {"foods": foods, "documents_indexed": docs_indexed, "documents_total": docs_total,
            "chat_sessions": chat_sessions, "chat_messages": chat_messages}


async def overview(db: AsyncSession, days: int) -> dict:
    start, end = window(days)
    return {
        "days": days, "start": start, "end": end,
        "users": await users_stats(db, start, end),
        "training": await training_stats(db, start, end, days),
        "nutrition": await nutrition_stats(db, start, end),
        "system": await system_stats(db, start, end),
    }
