"""Tests danh sách người dùng (/admin/users/overview) — tab "Người dùng" trang Quản trị, chỉ xem.

Postgres thật (fitai_test) trong transaction rollback; bảng users được xoá TRONG transaction (cascade) để số liệu
tính tay được. Không gọi LLM.
"""
import json
import uuid
from datetime import datetime, time, timedelta, timezone

import pytest
from sqlalchemy import text

from models.body_metric import BodyMetric
from models.chat import ChatMessage, ChatSession
from models.meal_log import MealLog, MealType
from models.profile import UserProfile
from models.training import ProgramGoal, TrainingLevel, TrainingProgram
from models.training_progress import (
    EnrollmentStatus, ProgramDayCompletion, ProgramEnrollment, WorkoutCategory, WorkoutLog,
)
from models.user import User, UserRole
from scripts.make_admin import set_role
from services.conversations import vn_day_start
from services.meals import today_vn
from tests.test_admin_api import register
from tests.test_meals_api import client, foods, require_postgres  # noqa: F401

URL = "/api/v1/admin/users/overview"
FULL_NAME = "Zq Họ Tên Bí Mật"
HASH = "Zqhash-khong-dung-duoc"
SECRET_ACTIVITY = "Zqhoạt động bí mật"
SECRET_NOTE = "Zqghi chú bí mật"
SECRET_CHAT = "Zqnội dung chat bí mật"
SECRET_MEDICAL = "Zqbệnh nền bí mật"
ROW_KEYS = {"email", "created_on", "last_active_on", "tenure_days", "days_since_active", "workout_sessions",
            "minutes_known", "meals_logged", "chat_messages", "status"}


@pytest.fixture
async def ctx(client, db_session):
    await db_session.execute(text("DELETE FROM users"))
    admin_email, headers = await register(client, "usadm")
    await set_role(db_session, admin_email, UserRole.ADMIN)
    return {"admin": headers, "admin_email": admin_email}


async def add_user(db, tag, created_at, role=UserRole.USER, active=True) -> User:
    u = User(email=f"zq_{tag}_{uuid.uuid4().hex[:6]}@example.com", hashed_password=HASH, full_name=FULL_NAME,
             role=role, is_active=active, created_at=created_at)
    db.add(u)
    await db.flush()
    return u


def chat(user, at, content=SECRET_CHAT, with_reply=True):
    s = ChatSession(user_id=user.id, title="Zqtiêu đề", created_at=at)
    s.messages.append(ChatMessage(role="user", content=content, created_at=at))
    if with_reply:
        s.messages.append(ChatMessage(role="assistant", content="Trả lời", created_at=at + timedelta(seconds=1)))
    return s


@pytest.fixture
async def sample(db_session, ctx, foods):
    """a: hoạt động gần nhất T-1, đăng ký T-20 → gắn bó 19; b: T-10 / T-30 → 20; c: chưa hoạt động;
    d: bị khoá, T-35 / T-40 → 5; admin2 có hoạt động nhưng bị loại."""
    db = db_session
    T = today_vn()
    d = lambda n: T - timedelta(days=n)  # noqa: E731
    a = await add_user(db, "a", vn_day_start(d(20)))
    b = await add_user(db, "b", vn_day_start(d(30)))
    c = await add_user(db, "c", vn_day_start(d(3)))
    locked = await add_user(db, "d", vn_day_start(d(40)), active=False)
    admin2 = await add_user(db, "adm2", vn_day_start(d(50)), role=UserRole.ADMIN)
    program = TrainingProgram(slug=f"zq-users-{uuid.uuid4().hex[:6]}", title="Zq chương trình",
                              goal_tag=ProgramGoal.GENERAL, level=TrainingLevel.BEGINNER, duration_days=7)
    db.add(program)
    await db.flush()
    enr = ProgramEnrollment(user_id=a.id, program_id=program.id, started_on=d(5), status=EnrollmentStatus.ACTIVE)
    db.add(enr)
    await db.flush()
    wl = lambda u, n, m: WorkoutLog(user_id=u.id, trained_on=d(n), activity_name=SECRET_ACTIVITY,  # noqa: E731
                                    category=WorkoutCategory.CARDIO, duration_min=m, notes=SECRET_NOTE)
    db.add_all([
        wl(a, 2, 30), wl(a, 5, 20),
        ProgramDayCompletion(enrollment_id=enr.id, day_number=1, completed_on=d(1), minutes_done=None),
        MealLog(user_id=a.id, food_id=foods.pho.id, eaten_on=d(3), meal_type=MealType.SANG, grams=100),
        MealLog(user_id=b.id, food_id=foods.pho.id, eaten_on=d(10), meal_type=MealType.SANG, grams=100),
        MealLog(user_id=b.id, food_id=foods.gao.id, eaten_on=d(12), meal_type=MealType.TOI, grams=100),
        chat(b, vn_day_start(d(10)) + timedelta(hours=1)),
        BodyMetric(user_id=locked.id, measured_on=d(35), weight_kg=77.7),
        wl(admin2, 0, 45),
        UserProfile(user_id=a.id, weight_kg=88.8, medical_notes=SECRET_MEDICAL),
    ])
    await db.flush()
    return {"T": T, "a": a, "b": b, "c": c, "d": locked, "admin2": admin2}


async def get(client, headers, **params):
    res = await client.get(URL, params=params, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


# ── Quyền, tham số ──────────────────────────────────────────────────────────
async def test_auth_matrix_and_no_store(client, ctx):
    assert (await client.get(URL)).status_code == 401
    _, user_headers = await register(client, "ususr")
    res = await client.get(URL, headers=user_headers)
    assert res.status_code == 403 and res.headers["cache-control"] == "no-store"
    res = await client.get(URL, headers=ctx["admin"])
    assert res.status_code == 200 and res.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("params", [{"sort": "email"}, {"sort": ""}, {"page": 0}, {"page": "x"},
                                    {"page_size": 51}, {"page_size": 0}])
async def test_invalid_params_422(client, ctx, params):
    res = await client.get(URL, params=params, headers=ctx["admin"])
    assert res.status_code == 422 and res.headers["cache-control"] == "no-store"


# ── Số liệu ─────────────────────────────────────────────────────────────────
async def test_rows_hand_computed(client, ctx, sample):
    T = sample["T"]
    body = await get(client, ctx["admin"])
    assert (body["total"], body["users_total"], body["with_activity"]) == (4, 4, 3)
    assert body["avg_tenure_days"] == round((19 + 20 + 5) / 3, 1)
    rows = {r["email"]: r for r in body["items"]}
    assert ctx["admin_email"] not in rows and sample["admin2"].email not in rows
    a, b, c, d = (rows[sample[k].email] for k in "abcd")
    assert all(set(r) == ROW_KEYS for r in rows.values())
    assert a == {"email": sample["a"].email, "created_on": str(T - timedelta(days=20)),
                 "last_active_on": str(T - timedelta(days=1)), "tenure_days": 19, "days_since_active": 1,
                 "workout_sessions": 3, "minutes_known": 50, "meals_logged": 1, "chat_messages": 0, "status": "active"}
    assert (b["last_active_on"], b["tenure_days"], b["days_since_active"]) == (str(T - timedelta(days=10)), 20, 10)
    assert (b["meals_logged"], b["chat_messages"], b["workout_sessions"], b["status"]) == (2, 1, 0, "inactive")
    assert (c["last_active_on"], c["tenure_days"], c["days_since_active"], c["status"]) == (None, None, None, "new")
    assert (c["workout_sessions"], c["minutes_known"], c["meals_logged"], c["chat_messages"]) == (0, 0, 0, 0)
    assert (d["tenure_days"], d["status"]) == (5, "locked")


async def test_missing_minutes_not_defaulted(client, ctx, sample):
    a = next(r for r in (await get(client, ctx["admin"]))["items"] if r["email"] == sample["a"].email)
    assert a["minutes_known"] == 50 and a["minutes_known"] != 50 + 20


@pytest.mark.parametrize("sort,order", [("last_active", "abdc"), ("tenure", "badc"), ("sessions", "acbd"),
                                        ("created", "cabd")])
async def test_sorting(client, ctx, sample, sort, order):
    items = (await get(client, ctx["admin"], sort=sort))["items"]
    assert [r["email"] for r in items] == [sample[k].email for k in order]


async def test_pagination(client, ctx, sample):
    p1 = await get(client, ctx["admin"], sort="created", page=1, page_size=3)
    p2 = await get(client, ctx["admin"], sort="created", page=2, page_size=3)
    p3 = await get(client, ctx["admin"], sort="created", page=3, page_size=3)
    assert (p1["total"], p1["page"], p1["page_size"], len(p1["items"])) == (4, 1, 3, 3)
    assert (p2["page"], len(p2["items"])) == (2, 1) and p2["items"][0]["email"] == sample["d"].email
    assert p3["items"] == [] and p3["total"] == 4
    assert len({r["email"] for r in p1["items"] + p2["items"]}) == 4


async def test_avg_tenure_hidden_below_min_group(client, ctx, db_session):
    T = today_vn()
    u = await add_user(db_session, "solo", vn_day_start(T - timedelta(days=9)))
    db_session.add(BodyMetric(user_id=u.id, measured_on=T, weight_kg=60))
    await db_session.flush()
    body = await get(client, ctx["admin"])
    assert body["with_activity"] == 1 and body["avg_tenure_days"] is None
    assert body["items"][0]["tenure_days"] == 9


async def test_timezone_day_boundary(client, ctx, db_session):
    T = today_vn()
    utc = lambda day, h, m: datetime.combine(day, time(h, m), tzinfo=timezone.utc)  # noqa: E731
    u = await add_user(db_session, "tz", utc(T - timedelta(days=2), 17, 30))      # 00:30 ngày T-1 giờ VN
    db_session.add(chat(u, utc(T - timedelta(days=1), 17, 30), with_reply=False))  # 00:30 ngày T giờ VN
    await db_session.flush()
    row = (await get(client, ctx["admin"]))["items"][0]
    assert row["created_on"] == str(T - timedelta(days=1)) and row["last_active_on"] == str(T)
    assert (row["tenure_days"], row["days_since_active"], row["chat_messages"], row["status"]) == (1, 0, 1, "active")


async def test_empty_database(client, ctx):
    body = await get(client, ctx["admin"], sort="tenure", page=2)
    assert body == {"total": 0, "page": 2, "page_size": 20, "users_total": 0, "with_activity": 0,
                    "avg_tenure_days": None, "items": []}


async def test_response_has_email_but_no_private_fields(client, ctx, sample):
    for sort in ("last_active", "tenure", "sessions", "created"):
        body = await get(client, ctx["admin"], sort=sort)
        dumped = json.dumps(body, ensure_ascii=False)
        for k in "abcd":
            assert sample[k].email in dumped
        secrets = [FULL_NAME, HASH, SECRET_ACTIVITY, SECRET_NOTE, SECRET_CHAT, SECRET_MEDICAL, "Zqtiêu đề",
                   "88.8", "77.7", "hashed_password", "full_name", "password", "weight", "medical"]
        for k in ("a", "b", "c", "d", "admin2"):
            secrets += [str(sample[k].id), sample[k].id.hex]
        for secret in secrets:
            assert secret not in dumped, secret
