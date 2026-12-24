"""Tests thống kê tổng quan (/admin/stats/overview) — tab "Tổng quan" trang Quản trị.

Postgres thật (fitai_test) trong transaction rollback. Mỗi test xoá bảng users TRONG transaction (cascade sang dữ liệu
hoạt động) rồi tạo dữ liệu mẫu, nên số liệu tính tay được. Không gọi LLM.
"""
import json
import uuid
from datetime import datetime, time, timedelta, timezone

import pytest
from sqlalchemy import func, select, text

from models.body_metric import BodyMetric
from models.chat import ChatMessage, ChatSession
from models.food import Food
from models.knowledge_document import DocumentStatus, KnowledgeDocument
from models.meal_log import MealLog, MealType
from models.training import ProgramGoal, TrainingLevel, TrainingProgram
from models.training_progress import (
    EnrollmentStatus, ProgramDayCompletion, ProgramEnrollment, WorkoutCategory, WorkoutLog,
)
from models.user import User, UserRole
from scripts.make_admin import set_role
from services import admin_stats, conversations as conv
from services.conversations import vn_day_start
from services.meals import today_vn
from tests.test_admin_api import register
from tests.test_meals_api import client, foods, require_postgres  # noqa: F401

URL = "/api/v1/admin/stats/overview"
SECRET_ACTIVITY = "Zqhoạt động bí mật"
SECRET_NOTE = "Zqghi chú bí mật"
SECRET_CUSTOM = "Zqmón tự đặt bí mật"
SECRET_LABEL = "Zqnhãn bí mật"
FULL_NAME = "Zqstats Người Thử"
PROGRAM_TITLE = "Zqchương trình thử"


@pytest.fixture
async def ctx(client, db_session):
    """Bảng users rỗng trong transaction, rồi một admin và một người dùng thường đăng ký qua API."""
    await db_session.execute(text("DELETE FROM users"))
    admin_email, admin_headers = await register(client, "stadm")
    await set_role(db_session, admin_email, UserRole.ADMIN)
    user_email, user_headers = await register(client, "stusr")
    u0 = (await db_session.execute(select(User).where(User.email == user_email))).scalar_one()
    return {"admin": admin_headers, "user": user_headers, "u0": u0, "emails": [admin_email, user_email]}


async def add_user(db, tag, created_at, role=UserRole.USER, active=True) -> User:
    u = User(email=f"stats_{tag}_{uuid.uuid4().hex[:6]}@example.com", hashed_password="x",
             full_name=f"{FULL_NAME} {tag}", role=role, is_active=active, created_at=created_at)
    db.add(u)
    await db.flush()
    return u


def workout(user, day, minutes, category=WorkoutCategory.CARDIO):
    return WorkoutLog(user_id=user.id, trained_on=day, activity_name=SECRET_ACTIVITY, category=category,
                      duration_min=minutes, notes=SECRET_NOTE)


def meal(user, day, food):
    return MealLog(user_id=user.id, food_id=food.id, eaten_on=day, meal_type=MealType.SANG, grams=100)


@pytest.fixture
async def sample(db_session, ctx, foods):
    """Dữ liệu tính tay ở test_hand_computation (T = hôm nay giờ VN, cửa sổ 7 ngày = T-6..T)."""
    db = db_session
    T = today_vn()
    d = lambda n: T - timedelta(days=n)  # noqa: E731
    old = vn_day_start(d(40))
    u1, u2, u3, u4 = [await add_user(db, f"u{i}", old) for i in range(1, 5)]
    locked = await add_user(db, "locked", old, active=False)
    admin2 = await add_user(db, "adm2", old, role=UserRole.ADMIN)

    program = TrainingProgram(slug=f"zq-stats-{uuid.uuid4().hex[:6]}", title=PROGRAM_TITLE,
                              goal_tag=ProgramGoal.GENERAL, level=TrainingLevel.BEGINNER, duration_days=14)
    db.add(program)
    await db.flush()

    def enroll(user, status):
        return ProgramEnrollment(user_id=user.id, program_id=program.id, started_on=d(30), status=status,
                                 ended_on=None if status == EnrollmentStatus.ACTIVE else d(1))
    e1, e2, e3, e4, e5 = (enroll(u1, EnrollmentStatus.ACTIVE), enroll(u2, EnrollmentStatus.COMPLETED),
                          enroll(u3, EnrollmentStatus.ABANDONED), enroll(u4, EnrollmentStatus.COMPLETED),
                          enroll(locked, EnrollmentStatus.COMPLETED))
    db.add_all([e1, e2, e3, e4, e5])
    await db.flush()

    db.add_all([
        # Buổi tự ghi: 4 buổi của người được tính trong cửa sổ; u4 ngoài cửa sổ 7 ngày; locked/admin2 bị loại
        workout(u1, d(0), 30), workout(u2, d(1), 20), workout(u3, d(2), 40),
        workout(u1, d(3), 10, WorkoutCategory.STRENGTH), workout(u4, d(10), 50),
        workout(locked, d(0), 99), workout(admin2, d(0), 99),
        # Ngày hoàn thành chương trình: 2 ngày không có phút (KHÔNG được tính 20 phút)
        ProgramDayCompletion(enrollment_id=e1.id, day_number=1, completed_on=d(0), minutes_done=None),
        ProgramDayCompletion(enrollment_id=e1.id, day_number=2, completed_on=d(1), minutes_done=25),
        ProgramDayCompletion(enrollment_id=e2.id, day_number=1, completed_on=d(2), minutes_done=None),
        ProgramDayCompletion(enrollment_id=e5.id, day_number=1, completed_on=d(0), minutes_done=60),
        # Bữa ăn: phở 3 người (giữ), gạo 1 người (gộp "Khác"), 1 món từ nhãn (đếm bữa, không vào top)
        meal(u1, d(0), foods.pho), meal(u2, d(0), foods.pho), meal(u3, d(0), foods.pho),
        meal(u1, d(1), foods.gao), meal(u1, d(1), foods.gao), meal(locked, d(0), foods.pho),
        MealLog(user_id=u3.id, food_id=None, custom_food_name=SECRET_CUSTOM, label_name=SECRET_LABEL,
                label_unit="g", label_energy_kcal_100=200, eaten_on=d(0), meal_type=MealType.TRUA, grams=50),
        BodyMetric(user_id=u4.id, measured_on=d(20), weight_kg=70),
    ])
    now = datetime.now(timezone.utc)
    s = ChatSession(user_id=ctx["u0"].id, title="Zqtiêu đề bí mật", created_at=now)
    s.messages.append(ChatMessage(role="user", content="Zqnội dung bí mật", created_at=now))
    s.messages.append(ChatMessage(role="assistant", content="Trả lời", created_at=now + timedelta(seconds=1)))
    db.add(s)
    await db.flush()
    return {"T": T, "users": [u1, u2, u3, u4, locked, admin2]}


async def get(client, headers, days=7):
    res = await client.get(URL, params={"days": days}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


# ── Quyền, tham số, header ──────────────────────────────────────────────────
async def test_auth_matrix_and_no_store(client, ctx):
    assert (await client.get(URL)).status_code == 401
    assert (await client.get(URL, headers=ctx["user"])).status_code == 403
    res = await client.get(URL, headers=ctx["admin"])
    assert res.status_code == 200
    assert res.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("days", ["14", "0", "abc", "-7"])
async def test_invalid_days_422(client, ctx, days):
    res = await client.get(URL, params={"days": days}, headers=ctx["admin"])
    assert res.status_code == 422
    assert res.headers["cache-control"] == "no-store"


# ── Số liệu ─────────────────────────────────────────────────────────────────
async def test_hand_computation(client, ctx, sample, db_session):
    T = sample["T"]
    body = await get(client, ctx["admin"])
    assert body["days"] == 7 and body["start"] == str(T - timedelta(days=6)) and body["end"] == str(T)

    u = body["users"]
    # Được tính: u0 (đăng ký qua API, hôm nay), u1..u4. Loại: 2 admin, 1 bị khoá
    assert (u["total"], u["excluded_admin"], u["excluded_locked"], u["new"]) == (5, 2, 1, 1)
    # 7 ngày: u0 (chat), u1, u2, u3 (tập/ăn); 30 ngày: thêm u4 (buổi tập T-10, số đo T-20). locked/admin2 không tính
    assert (u["active_7d"], u["active_30d"]) == (4, 5)
    assert len(u["series"]) == 7 and u["series"][-1] == {"date": str(T), "new": 1}
    assert sum(p["new"] for p in u["series"]) == 1

    t = body["training"]
    # 4 buổi tự ghi + 3 ngày chương trình; phút đã biết = 30+20+40+10+25 = 125 trên 5 buổi
    assert t["sessions"] == 7
    assert t["minutes_known"] == 125 and t["sessions_without_minutes"] == 2
    assert t["avg_min_per_session"] == 25.0
    assert t["users_with_session"] == 3
    assert t["avg_sessions_per_user_week"] == 2.33          # 7 / 3 / (7/7)
    assert t["enrollments"] == {"active": 1, "completed": 2, "abandoned": 1, "completion_pct": 66.7}
    assert t["by_category"] == [{"name": "cardio", "count": 3}, {"name": "Khác", "count": 1}]
    # Chương trình chỉ có 2 người (u1, u2) → gộp "Khác"
    assert t["top_programs"] == [{"name": "Khác", "count": 3}]
    by_day = {p["date"]: (p["sessions"], p["minutes"]) for p in t["series"]}
    assert len(by_day) == 7
    assert by_day[str(T)] == (2, 30)
    assert by_day[str(T - timedelta(days=1))] == (2, 45)
    assert by_day[str(T - timedelta(days=2))] == (2, 40)
    assert by_day[str(T - timedelta(days=3))] == (1, 10)
    assert sum(s for s, _ in by_day.values()) == 7

    n = body["nutrition"]
    assert (n["meals"], n["users_logging"]) == (6, 3)
    assert n["top_foods"] == [{"name": "Zqbánh phở thử", "count": 3}, {"name": "Khác", "count": 2}]
    meals_by_day = {p["date"]: p["meals"] for p in n["series"]}
    assert meals_by_day[str(T)] == 4 and meals_by_day[str(T - timedelta(days=1))] == 2
    assert sum(meals_by_day.values()) == 6

    s = body["system"]
    assert s["foods"] == (await db_session.execute(select(func.count()).select_from(Food))).scalar_one()
    docs = (await db_session.execute(select(func.count()).select_from(KnowledgeDocument))).scalar_one()
    indexed = (await db_session.execute(select(func.count()).select_from(KnowledgeDocument).where(
        KnowledgeDocument.status == DocumentStatus.INDEXED))).scalar_one()
    assert (s["documents_total"], s["documents_indexed"]) == (docs, indexed)
    assert (s["chat_sessions"], s["chat_messages"]) == (1, 2)
    conv_stats = await conv.stats(db_session, 7)
    assert (s["chat_sessions"], s["chat_messages"]) == (conv_stats["sessions"], conv_stats["messages"])


async def test_thirty_day_window(client, ctx, sample):
    t = (await get(client, ctx["admin"], 30))["training"]
    # thêm buổi của u4 (T-10, 50 phút): 8 buổi, 4 người
    assert (t["sessions"], t["minutes_known"], t["users_with_session"]) == (8, 175, 4)
    assert t["avg_sessions_per_user_week"] == round(8 / 4 / (30 / 7), 2)
    assert len(t["series"]) == 30


async def test_missing_minutes_never_default_to_20(client, ctx, sample):
    t = (await get(client, ctx["admin"]))["training"]
    assert t["minutes_known"] == 125 and t["minutes_known"] != 125 + 2 * 20
    assert t["sessions_without_minutes"] == 2


async def test_avg_per_user_hidden_below_min_group(client, ctx, db_session):
    T = today_vn()
    users = [await add_user(db_session, f"g{i}", vn_day_start(T - timedelta(days=40))) for i in range(2)]
    db_session.add_all([workout(users[0], T, 30), workout(users[1], T, 30), workout(users[1], T, 30)])
    await db_session.flush()
    t = (await get(client, ctx["admin"]))["training"]
    assert t["users_with_session"] == 2 and t["sessions"] == 3
    assert t["avg_sessions_per_user_week"] is None
    assert t["by_category"] == [{"name": "Khác", "count": 3}]


async def test_timezone_day_boundary(client, ctx, db_session):
    T = today_vn()
    utc = lambda day, h, m: datetime.combine(day, time(h, m), tzinfo=timezone.utc)  # noqa: E731
    await add_user(db_session, "tz1730", utc(T - timedelta(days=1), 17, 30))   # 00:30 ngày T giờ VN
    await add_user(db_session, "tz1630", utc(T - timedelta(days=1), 16, 30))   # 23:30 ngày T-1 giờ VN
    start = T - timedelta(days=6)
    await add_user(db_session, "in", vn_day_start(start))                       # 00:00 ngày đầu cửa sổ
    await add_user(db_session, "out", vn_day_start(start) - timedelta(seconds=1))  # 23:59:59 hôm trước
    u = (await get(client, ctx["admin"]))["users"]
    series = {p["date"]: p["new"] for p in u["series"]}
    # u0 (đăng ký hôm nay) + tz1730 cùng ngày T
    assert series[str(T)] == 2
    assert series[str(T - timedelta(days=1))] == 1
    assert series[str(start)] == 1
    assert u["new"] == 4 and u["total"] == 5


async def test_empty_database(client, ctx, db_session):
    await db_session.delete(ctx["u0"])
    await db_session.flush()
    body = await get(client, ctx["admin"], 90)
    u, t, n = body["users"], body["training"], body["nutrition"]
    assert (u["total"], u["new"], u["active_7d"], u["active_30d"], u["excluded_admin"]) == (0, 0, 0, 0, 1)
    assert all(p["new"] == 0 for p in u["series"]) and len(u["series"]) == 90
    assert (t["sessions"], t["minutes_known"], t["sessions_without_minutes"], t["users_with_session"]) == (0, 0, 0, 0)
    assert t["avg_min_per_session"] is None and t["avg_sessions_per_user_week"] is None
    assert t["enrollments"] == {"active": 0, "completed": 0, "abandoned": 0, "completion_pct": None}
    assert t["by_category"] == [] and t["top_programs"] == []
    assert all(p["sessions"] == 0 and p["minutes"] == 0 for p in t["series"])
    assert (n["meals"], n["users_logging"], n["top_foods"]) == (0, 0, [])
    assert body["system"]["chat_sessions"] == 0 and body["system"]["chat_messages"] == 0


async def test_response_never_contains_identity_or_free_text(client, ctx, sample):
    for days in admin_stats.STATS_DAYS:
        dumped = json.dumps(await get(client, ctx["admin"], days), ensure_ascii=False)
        secrets = [*ctx["emails"], FULL_NAME, SECRET_ACTIVITY, SECRET_NOTE, SECRET_CUSTOM, SECRET_LABEL,
                   "Zqtiêu đề bí mật", "Zqnội dung bí mật", "@example.com"]
        for user in [ctx["u0"], *sample["users"]]:
            secrets += [str(user.id), user.id.hex]
        for secret in secrets:
            assert secret not in dumped, secret


# ── Hàm thuần ───────────────────────────────────────────────────────────────
def test_top_with_other_keeps_at_most_five_and_merges_small_groups():
    rows = [(f"m{i}", 10 - i, 3) for i in range(7)] + [("nho", 50, 2)]
    out = admin_stats.top_with_other(rows)
    assert [r["name"] for r in out] == ["m0", "m1", "m2", "m3", "m4", "Khác"]
    assert out[-1]["count"] == 50 + 5 + 4          # nhóm nhỏ + m5 (5), m6 (4)
    assert admin_stats.top_with_other([]) == []
    assert admin_stats.MIN_GROUP == 3
