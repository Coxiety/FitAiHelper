"""Migration 7b2e9c4d1f30 (photo_consent_at + meal_photo_scans): chạy downgrade() rồi upgrade() TRONG một transaction
và ROLLBACK, nên không đổi DB dev (Postgres hỗ trợ DDL trong transaction). Thử upgrade/downgrade/upgrade thật đã chạy
trên một DB thử riêng trong container (xem docs/PROJECT_STATE.md)."""
import importlib.util
import pathlib

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text

from core.config import settings

MIGRATION = pathlib.Path(__file__).resolve().parents[1] / "alembic/versions/7b2e9c4d1f30_add_meal_photo_consent_and_scans.py"


def load_migration():
    spec = importlib.util.spec_from_file_location("mig_7b2e9c4d1f30", MIGRATION)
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
        trans.rollback()
        conn.close()
        engine.dispose()


def state(conn) -> tuple[bool, bool]:
    insp = inspect(conn)
    has_col = "photo_consent_at" in {c["name"] for c in insp.get_columns("user_profiles")}
    return has_col, insp.has_table("meal_photo_scans")


def test_revision_chain_follows_main_head():
    mig = load_migration()
    assert mig.revision == "7b2e9c4d1f30" and mig.down_revision == "e4c1a8f2d905"
    versions = MIGRATION.parent
    # Không có migration nào của nhánh bạn (telegram, workout_logs, migration gộp, nhãn dinh dưỡng)
    for rev in ("a8d0fa0cf86f", "f3b9c1a7d402", "b9e414a10e2f", "c5e9f1a4b208"):
        assert not list(versions.glob(f"{rev}_*.py"))


def test_downgrade_then_upgrade_in_rolled_back_transaction(sync_conn):
    mig = load_migration()
    assert state(sync_conn) == (True, True), "DB dev chưa chạy alembic upgrade head"
    user_id = sync_conn.execute(text(
        "INSERT INTO users (id, email, hashed_password, is_active, is_superuser) "
        "VALUES (gen_random_uuid(), 'zq.mig.photo@example.com', 'x', true, false) RETURNING id")).scalar_one()
    sync_conn.execute(text("INSERT INTO user_profiles (id, user_id, photo_consent_at) VALUES "
                           "(gen_random_uuid(), :u, now())"), {"u": user_id})
    sync_conn.execute(text("INSERT INTO meal_photo_scans (user_id, scanned_on, count) VALUES (:u, '2026-11-30', 2)"),
                      {"u": user_id})

    with Operations.context(MigrationContext.configure(sync_conn)):
        mig.downgrade()
    assert state(sync_conn) == (False, False)
    # Hồ sơ vẫn còn (chỉ mất cột đồng ý)
    assert sync_conn.execute(text("SELECT count(*) FROM user_profiles WHERE user_id = :u"), {"u": user_id}).scalar() == 1

    with Operations.context(MigrationContext.configure(sync_conn)):
        mig.upgrade()
    assert state(sync_conn) == (True, True)
    assert sync_conn.execute(text("SELECT photo_consent_at FROM user_profiles WHERE user_id = :u"),
                             {"u": user_id}).scalar() is None
    cols = {c["name"]: c for c in inspect(sync_conn).get_columns("meal_photo_scans")}
    assert set(cols) == {"user_id", "scanned_on", "count"} and cols["count"]["nullable"] is False
    with pytest.raises(Exception):
        with sync_conn.begin_nested():
            sync_conn.execute(text("INSERT INTO meal_photo_scans (user_id, scanned_on, count) "
                                   "VALUES (:u, '2026-11-30', -1)"), {"u": user_id})
