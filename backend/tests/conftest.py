"""
conftest.py — Fixtures dùng chung cho toàn bộ test suite.

DATABASE: PostgreSQL RIÊNG cho test (mặc định `fitai_test`, cùng instance Postgres với dev), KHÔNG dùng `fitai_db`.
- Ưu tiên biến TEST_DATABASE_URL; không có thì lấy DATABASE_URL trong môi trường và thay tên DB bằng `fitai_test`.
- Giá trị được ghi vào os.environ["DATABASE_URL"] TRƯỚC khi import app, nên settings, engine của app và mọi fixture
  đều dùng DB test (biến môi trường ưu tiên hơn file .env).
- Chốt chặn: tên DB không chứa "test" thì dừng toàn bộ phiên pytest trước khi chạy test nào.
DB test phải được tạo và chạy `alembic upgrade head` trước (xem docs/PROJECT_STATE.md).

Mỗi test chạy trong một transaction riêng được ROLLBACK sau khi kết thúc.
NullPool được dùng để mỗi test tạo connection mới trên event loop của nó,
tránh lỗi "Future attached to a different loop" với asyncpg.
"""
import os
import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

# Đặt SECRET_KEY TRƯỚC khi import app để tránh ValidationError
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-backend-unit-testing")

TEST_DB_NAME = "fitai_test"


def _test_database_url() -> str | None:
    explicit = os.environ.get("TEST_DATABASE_URL", "").strip()
    if explicit:
        return explicit
    base = os.environ.get("DATABASE_URL", "").strip()
    if not base:
        return None
    return make_url(base).set(database=TEST_DB_NAME).render_as_string(hide_password=False)


_url = _test_database_url()
if _url is None:
    pytest.exit("Chưa có TEST_DATABASE_URL hoặc DATABASE_URL trong môi trường: không chạy test để tránh "
                "rơi về DB dev trong .env", returncode=2)
os.environ["DATABASE_URL"] = _url

from main import app  # noqa: E402
from core.database import get_db  # noqa: E402
from core.config import settings  # noqa: E402

_db_name = make_url(settings.DATABASE_URL).database or ""
if "test" not in _db_name:
    pytest.exit(f"DATABASE_URL của test trỏ tới DB '{_db_name}' (tên không chứa 'test'): dừng để bảo vệ DB dev",
                returncode=2)


@pytest.fixture
async def db_session():
    """
    AsyncSession chạy trong transaction tự rollback sau mỗi test.
    NullPool: mỗi fixture call tạo connection mới → không bị lẫn event loop giữa các test.
    """
    engine = create_async_engine(settings.DATABASE_URL, echo=False, poolclass=NullPool)
    async with engine.connect() as conn:
        await conn.begin()
        session = AsyncSession(bind=conn, expire_on_commit=False)
        try:
            yield session
        finally:
            await session.close()
            await conn.rollback()
    await engine.dispose()


@pytest.fixture
async def async_client(db_session: AsyncSession):
    """
    HTTP test client gắn với db_session (transaction tự rollback).
    Tất cả request trong một test dùng chung session → đảm bảo nhất quán.
    """
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()
