"""Lát H1: món ghi từ nhãn dinh dưỡng bao bì (food_id NULL) — migration 1b04275102ac, ràng buộc và hồi quy.

Chưa có endpoint lưu món từ nhãn (lát H2): test chèn dòng nhật ký trực tiếp qua ORM, trong transaction tự rollback
(db_session). Kiểm tra mọi chỗ đọc nhật ký vẫn tính món từ nhãn: danh sách ngày, tổng ngày, agent get_daily_summary,
thống kê tuần, sửa số gam, xoá. Không gọi Gemini.
"""
import importlib.util
import pathlib
import uuid

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from httpx import AsyncClient
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.exc import IntegrityError

from core.config import settings
from models.meal_log import LABEL_PER_100, MealLog, MealType
from models.user import User
from services import meals as meal_service
from services import progress as progress_service
from services.chat_service import ChatService
from tests.test_meals_api import MEALS_URL, client, foods, require_postgres  # noqa: F401 — fixture dùng chung

MIGRATION = pathlib.Path(__file__).resolve().parents[1] / "alembic/versions/1b04275102ac_add_label_meals.py"
# Sữa hộp: trên 100 ml theo nhãn
MILK = {"energy_kcal": 62.0, "protein_g": 3.0, "fat_g": 3.2, "carb_g": 4.8, "fiber_g": None}


async def make_user(db) -> uuid.UUID:
    user = User(email=f"label-{uuid.uuid4().hex[:12]}@fitai.vn", hashed_password="x")
    db.add(user)
    await db.flush()
    return user.id


def label_meal(user_id, grams=180.0, per_100=MILK, unit="ml", meal_type=MealType.SANG, **overrides) -> MealLog:
    """Dòng nhật ký từ nhãn với ảnh chụp tính như server (label_snapshot)."""
    meal = MealLog(user_id=user_id, food_id=None, eaten_on=meal_service.today_vn(), meal_type=meal_type, grams=grams,
                   label_name="Zqsữa tươi ít đường", label_serving_text="1 hộp 180 ml", label_unit=unit,
                   **{LABEL_PER_100[f]: v for f, v in per_100.items()})
    for field_name, value in meal_service.label_snapshot(meal, grams).items():
        setattr(meal, field_name, value)
    for key, value in overrides.items():
        setattr(meal, key, value)
    return meal


async def add_label(db, user_id, **kw) -> MealLog:
    meal = label_meal(user_id, **kw)
    db.add(meal)
    await db.flush()
    return meal


async def add_catalog(db, user_id, food, grams) -> MealLog:
    return await meal_service.create_meal(db, user_id, food.id, grams, MealType.SANG)


# ── Ràng buộc DB ─────────────────────────────────────────────────────────────
async def test_label_meal_row_is_accepted(db_session, require_postgres):
    uid = await make_user(db_session)
    meal = await add_label(db_session, uid)
    assert meal.is_label and meal.food_id is None
    assert (meal.energy_kcal, meal.protein_g, meal.fat_g, meal.carb_g, meal.fiber_g) == (111.6, 5.4, 5.8, 8.6, None)


@pytest.mark.parametrize("case,overrides", [
    ("có cả food_id và label_name", {"food_id": "FOOD"}),
    ("không có food_id lẫn label_name", {"label_name": None, "label_unit": None, "label_serving_text": None,
                                         "label_energy_kcal_100": None, "label_protein_g_100": None,
                                         "label_fat_g_100": None, "label_carb_g_100": None}),
    ("thiếu label_unit", {"label_unit": None}),
    ("thiếu label_energy_kcal_100", {"label_energy_kcal_100": None}),
    ("đơn vị lạ", {"label_unit": "kg"}),
    ("kcal trên 100 quá 1000", {"label_energy_kcal_100": 1200.0}),
    ("đạm trên 100 quá 100 g", {"label_protein_g_100": 150.0}),
    ("giá trị âm", {"label_fat_g_100": -1.0}),
])
async def test_label_constraints_reject(db_session, require_postgres, foods, case, overrides):
    uid = await make_user(db_session)
    if overrides.get("food_id") == "FOOD":
        overrides = {**overrides, "food_id": foods.pho.id}
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(label_meal(uid, **overrides))
            await db_session.flush()


async def test_catalog_row_cannot_carry_label_fields(db_session, require_postgres, foods):
    uid = await make_user(db_session)
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(MealLog(user_id=uid, food_id=foods.pho.id, eaten_on=meal_service.today_vn(),
                                   meal_type=MealType.SANG, grams=100, label_unit="g"))
            await db_session.flush()


# ── Đọc nhật ký: món từ nhãn không bị mất ───────────────────────────────────
async def test_list_meals_includes_label_meal(db_session, require_postgres, foods):
    uid = await make_user(db_session)
    await add_catalog(db_session, uid, foods.pho, 200)
    label = await add_label(db_session, uid)
    rows = await meal_service.list_meals(db_session, uid, meal_service.today_vn())
    assert len(rows) == 2
    assert [(m.id, f) for m, f in rows if m.is_label] == [(label.id, None)]
    assert [f.id for m, f in rows if not m.is_label] == [foods.pho.id]


async def test_daily_summary_counts_label_meal(db_session, require_postgres, foods):
    uid = await make_user(db_session)
    await add_catalog(db_session, uid, foods.pho, 200)                             # 286 kcal
    await add_label(db_session, uid)                                                # 111.6 kcal
    s = await meal_service.daily_summary(db_session, uid, meal_service.today_vn())
    assert s["entries_count"] == 2 and s["eaten"]["energy_kcal"] == round(286.0 + 111.6, 1)
    assert s["missing_by_nutrient"] == {"fiber_g": 1} and s["incomplete_entries"] == 1   # nhãn không in xơ: NULL
    assert meal_service.LABEL_CARB_NOTE.lower() in s["carb_note"]


async def test_carb_note_unchanged_without_label_meal(db_session, require_postgres, foods):
    uid = await make_user(db_session)
    await add_catalog(db_session, uid, foods.pho, 100)
    s = await meal_service.daily_summary(db_session, uid, meal_service.today_vn())
    assert s["carb_note"] == meal_service.CARB_NOTE


async def test_agent_daily_summary_counts_label_meal(db_session, require_postgres):
    """Công cụ get_daily_summary của agent đọc qua ChatService._load_daily_summary."""
    uid = await make_user(db_session)
    await add_label(db_session, uid, grams=250.0)
    s = await ChatService(db_session)._load_daily_summary(uid, meal_service.today_vn())
    assert s["entries_count"] == 1 and s["eaten"]["energy_kcal"] == 155.0


async def test_weekly_progress_counts_label_meal(db_session, require_postgres, foods):
    uid = await make_user(db_session)
    await add_catalog(db_session, uid, foods.gao, 100)                              # 344 kcal
    await add_label(db_session, uid)                                                # 111.6 kcal
    today = meal_service.today_vn().isoformat()
    full = await progress_service.progress(db_session, uid, 7)
    [day] = [d for d in full["series"] if d["date"] == today]
    assert day["entries_count"] == 2 and day["energy_kcal"] == round(344.0 + 111.6, 1)
    agent = await progress_service.progress_summary_for_agent(db_session, uid, 7)
    assert agent["stats"]["logged_days"] == 1
    [agent_day] = [d for d in agent["series"] if d["date"] == today]                # công cụ get_progress_summary
    assert agent_day["energy_kcal"] == round(344.0 + 111.6, 1)


# ── Sửa / xoá ────────────────────────────────────────────────────────────────
async def test_update_label_meal_recomputes_from_label_without_drift(db_session, require_postgres):
    uid = await make_user(db_session)
    meal = await add_label(db_session, uid)
    for grams in (333.0, 77.0, 180.0):                                              # sửa nhiều lần
        meal = await meal_service.update_meal(db_session, uid, meal.id, grams=grams)
    assert meal.grams == 180.0
    assert (meal.energy_kcal, meal.protein_g, meal.fat_g, meal.carb_g, meal.fiber_g) == (111.6, 5.4, 5.8, 8.6, None)
    meal = await meal_service.update_meal(db_session, uid, meal.id, grams=250.0, meal_type=MealType.PHU)
    assert (meal.energy_kcal, meal.meal_type, meal.label_unit) == (155.0, MealType.PHU, "ml")


async def test_update_catalog_meal_still_uses_foods(db_session, require_postgres, foods):
    uid = await make_user(db_session)
    meal = await add_catalog(db_session, uid, foods.pho, 100)
    meal = await meal_service.update_meal(db_session, uid, meal.id, grams=50)
    assert meal.energy_kcal == 71.5 and meal.label_name is None


async def test_get_meal_with_food_and_delete_label_meal(db_session, require_postgres):
    uid = await make_user(db_session)
    meal = await add_label(db_session, uid)
    got, food = await meal_service.get_meal_with_food(db_session, uid, meal.id)
    assert got.id == meal.id and food is None
    await meal_service.delete_meal(db_session, uid, meal.id)
    assert await meal_service.list_meals(db_session, uid, meal_service.today_vn()) == []


# ── API: GET / PATCH / DELETE với món từ nhãn ────────────────────────────────
async def test_api_list_patch_delete_label_meal(client: AsyncClient, db_session, foods):
    email = f"label_api_{uuid.uuid4().hex[:6]}@fitai.vn"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "Password@123"})
    res = await client.post("/api/v1/auth/login", data={"username": email, "password": "Password@123"},
                            headers={"Content-Type": "application/x-www-form-urlencoded"})
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}
    uid = (await db_session.execute(select(User.id).where(User.email == email))).scalar_one()
    res = await client.post(MEALS_URL, headers=headers, json={"food_id": foods.pho.id, "grams": 100, "meal_type": "sang"})
    assert res.status_code == 201 and res.json()["source"] == "catalog" and res.json()["unit"] == "g"
    meal = await add_label(db_session, uid)

    sang = (await client.get(MEALS_URL, headers=headers)).json()["meals"]["sang"]
    [lbl] = [e for e in sang if e["source"] == "label"]
    assert lbl["food_id"] is None and lbl["food_name"] == "Zqsữa tươi ít đường" and lbl["unit"] == "ml"
    assert lbl["serving_text"] == "1 hộp 180 ml" and lbl["refuse_pct"] is None and lbl["energy_kcal"] == 111.6
    assert lbl["carb_note"] == meal_service.LABEL_CARB_NOTE
    [cat] = [e for e in sang if e["source"] == "catalog"]
    assert cat["food_id"] == foods.pho.id and cat["carb_note"] is None and cat["serving_text"] is None

    summary = (await client.get(f"{MEALS_URL}/summary", headers=headers)).json()
    assert summary["eaten"]["energy_kcal"] == round(143.0 + 111.6, 1)

    res = await client.patch(f"{MEALS_URL}/{meal.id}", headers=headers, json={"grams": 250})
    assert res.status_code == 200 and res.json()["energy_kcal"] == 155.0 and res.json()["source"] == "label"
    assert (await client.delete(f"{MEALS_URL}/{meal.id}", headers=headers)).status_code == 204
    sang = (await client.get(MEALS_URL, headers=headers)).json()["meals"]["sang"]
    assert [e["source"] for e in sang] == ["catalog"]


# ── Migration ────────────────────────────────────────────────────────────────
def load_migration():
    spec = importlib.util.spec_from_file_location("mig_1b04275102ac", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def sync_conn():
    engine = create_engine(settings.DATABASE_URL.replace("+asyncpg", "+psycopg2"))
    try:
        conn = engine.connect()
    except Exception as exc:  # noqa: BLE001
        engine.dispose()
        pytest.skip(f"Không kết nối được PostgreSQL ({type(exc).__name__})")
    trans = conn.begin()
    try:
        yield conn
    finally:
        trans.rollback()                                                            # không đổi DB dev
        conn.close()
        engine.dispose()


def label_columns(conn) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns("meal_logs") if c["name"].startswith("label_")}


def test_revision_follows_single_head():
    mig = load_migration()
    assert mig.revision == "1b04275102ac" and mig.down_revision == "7b2e9c4d1f30"
    downs = [p for p in MIGRATION.parent.glob("*.py") if "'1b04275102ac'" in p.read_text().split("down_revision")[1][:40]]
    assert downs == []                                                              # chưa revision nào nối sau
    assert not list(MIGRATION.parent.glob("c5e9f1a4b208_*.py"))                     # không dùng migration của bạn


def test_downgrade_refused_with_label_rows_then_ok_without(sync_conn):
    mig = load_migration()
    assert len(label_columns(sync_conn)) == 8, "DB dev chưa chạy alembic upgrade head"
    # DB dev có thể đã có món từ nhãn thật (người dùng thử tay): chỉ ĐẾM, không đọc nội dung
    existing = sync_conn.execute(text("SELECT count(*) FROM meal_logs WHERE food_id IS NULL")).scalar()
    uid = sync_conn.execute(text(
        "INSERT INTO users (id, email, hashed_password, is_active, is_superuser) "
        "VALUES (gen_random_uuid(), 'zq.mig.label@example.com', 'x', true, false) RETURNING id")).scalar_one()
    sync_conn.execute(text(
        "INSERT INTO meal_logs (id, user_id, food_id, eaten_on, meal_type, grams, label_name, label_unit, "
        "label_energy_kcal_100, energy_kcal) VALUES (gen_random_uuid(), :u, NULL, '2026-12-01', 'sang', 180, "
        "'Zq sữa', 'ml', 62, 111.6)"), {"u": uid})
    with pytest.raises(RuntimeError, match=f"còn {existing + 1} mục nhật ký"):
        with Operations.context(MigrationContext.configure(sync_conn)):
            mig.downgrade()
    assert len(label_columns(sync_conn)) == 8                                       # không đổi gì

    sync_conn.execute(text("DELETE FROM meal_logs WHERE user_id = :u"), {"u": uid})
    if sync_conn.execute(text("SELECT count(*) FROM meal_logs WHERE food_id IS NULL")).scalar():
        pytest.skip("DB dev có món từ nhãn thật: không thử downgrade")
    with Operations.context(MigrationContext.configure(sync_conn)):
        mig.downgrade()
    cols = {c["name"]: c for c in inspect(sync_conn).get_columns("meal_logs")}
    assert label_columns(sync_conn) == set() and cols["food_id"]["nullable"] is False
    with Operations.context(MigrationContext.configure(sync_conn)):
        mig.upgrade()
    cols = {c["name"]: c for c in inspect(sync_conn).get_columns("meal_logs")}
    assert len(label_columns(sync_conn)) == 8 and cols["food_id"]["nullable"] is True
