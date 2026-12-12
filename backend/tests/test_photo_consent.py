"""Tests lượt quét ảnh (services/photo_quota.py) và API đồng ý gửi ảnh /meals/photo-consent (lát G2).

PostgreSQL THẬT, transaction tự rollback; không kết nối được Postgres → SKIP. Không gọi mô hình.
"""
import uuid
from datetime import date, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from core.config import settings
from models.meal_photo_scan import MealPhotoScan
from models.profile import UserProfile
from models.user import User
from services import photo_quota as pq

URL = "/api/v1/meals/photo-consent"
DAY = date(2026, 11, 30)


@pytest.fixture
async def client(async_client: AsyncClient) -> AsyncClient:
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    try:
        async with engine.connect():
            pass
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Không kết nối được PostgreSQL ({type(exc).__name__}) — bỏ qua test quét ảnh")
    finally:
        await engine.dispose()
    return async_client


async def make_user(db) -> uuid.UUID:
    user = User(email=f"zq_photo_{uuid.uuid4().hex[:8]}@example.com", hashed_password="x")
    db.add(user)
    await db.flush()
    return user.id


async def login(client: AsyncClient) -> dict:
    email = f"photo_{uuid.uuid4().hex[:8]}@fitai.vn"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "Password@123"})
    res = await client.post("/api/v1/auth/login", data={"username": email, "password": "Password@123"},
                            headers={"Content-Type": "application/x-www-form-urlencoded"})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


# ── Lượt quét ────────────────────────────────────────────────────────────────
async def test_reserve_counts_down_then_refuses(db_session):
    u = await make_user(db_session)
    assert [await pq.reserve_scan(db_session, u, 3, DAY) for _ in range(3)] == [2, 1, 0]
    with pytest.raises(pq.PhotoQuotaExceeded) as exc:
        await pq.reserve_scan(db_session, u, 3, DAY)
    assert "hết 3 lượt" in str(exc.value) and "0 giờ (giờ Việt Nam)" in str(exc.value)
    assert await pq.used_today(db_session, u, DAY) == 3


async def test_quota_is_per_user_and_per_day(db_session):
    a, b = await make_user(db_session), await make_user(db_session)
    await pq.reserve_scan(db_session, a, 1, DAY)
    with pytest.raises(pq.PhotoQuotaExceeded):
        await pq.reserve_scan(db_session, a, 1, DAY)
    assert await pq.reserve_scan(db_session, b, 1, DAY) == 0
    assert await pq.reserve_scan(db_session, a, 1, DAY + timedelta(days=1)) == 0
    assert await pq.used_today(db_session, a, DAY - timedelta(days=1)) == 0


async def test_lowering_limit_never_increases_count(db_session):
    u = await make_user(db_session)
    for _ in range(3):
        await pq.reserve_scan(db_session, u, 5, DAY)
    with pytest.raises(pq.PhotoQuotaExceeded):
        await pq.reserve_scan(db_session, u, 2, DAY)
    assert await pq.used_today(db_session, u, DAY) == 3


async def test_limit_zero_means_disabled_and_writes_nothing(db_session):
    u = await make_user(db_session)
    with pytest.raises(pq.PhotoQuotaExceeded) as exc:
        await pq.reserve_scan(db_session, u, 0, DAY)
    assert str(exc.value) == pq.DISABLED_TEXT
    rows = (await db_session.execute(select(MealPhotoScan).where(MealPhotoScan.user_id == u))).scalars().all()
    assert rows == []


async def test_scan_table_has_no_photo_or_content_columns():
    assert set(MealPhotoScan.__table__.columns.keys()) == {"user_id", "scanned_on", "count"}


# ── Đồng ý gửi ảnh (service) ─────────────────────────────────────────────────
async def test_consent_creates_profile_when_missing_and_can_be_revoked(db_session):
    u = await make_user(db_session)
    assert await pq.get_photo_consent(db_session, u) is None
    at = await pq.give_photo_consent(db_session, u)
    assert at is not None and await pq.get_photo_consent(db_session, u) == at
    await pq.revoke_photo_consent(db_session, u)
    assert await pq.get_photo_consent(db_session, u) is None
    await pq.revoke_photo_consent(db_session, u)            # rút lại lần hai: không lỗi


# ── API ──────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("method", ["get", "put", "delete"])
async def test_requires_login(client, method):
    kwargs = {"json": {"consent": True}} if method == "put" else {}
    assert (await getattr(client, method)(URL, **kwargs)).status_code == 401


def test_photo_consent_copy_follows_provider(monkeypatch):
    from api.routers.meals import _photo_consent_copy

    monkeypatch.setattr(settings, "LLM_PROVIDER", "openrouter")
    monkeypatch.setattr(settings, "OPENROUTER_MODEL", "qwen/qwen3.7-flash")
    provider, notice, no_consent = _photo_consent_copy()
    assert provider == "OpenRouter (qwen/qwen3.7-flash)"
    for phrase in ("ảnh bữa ăn hoặc nhãn dinh dưỡng", "gửi tới OpenRouter", "EXIF", "GPS", "không lưu ảnh", "rút lại"):
        assert phrase in notice
    assert "OpenRouter" in no_consent

    monkeypatch.setattr(settings, "LLM_PROVIDER", "gemini")
    provider, notice, no_consent = _photo_consent_copy()
    assert provider == "Google (mô hình Gemini)"
    assert "gửi tới Google" in notice
    assert "Google (mô hình Gemini)" in no_consent


async def test_status_defaults_and_notice(client):
    body = (await client.get(URL, headers=await login(client))).json()
    assert body["consented"] is False and body["consented_at"] is None
    assert body["daily_limit"] == settings.MEAL_PHOTO_DAILY_LIMIT
    assert body["used_today"] == 0 and body["remaining_today"] == settings.MEAL_PHOTO_DAILY_LIMIT
    assert body["max_bytes"] == settings.MEAL_PHOTO_MAX_BYTES
    assert body["accepted_types"] == ["image/jpeg", "image/png", "image/webp"]
    expected_provider = (
        f"OpenRouter ({(settings.OPENROUTER_MODEL or 'AI').strip()})"
        if settings.LLM_PROVIDER.strip().lower() == "openrouter"
        else "Google (mô hình Gemini)"
    )
    assert body["provider"] == expected_provider
    for phrase in ("ảnh bữa ăn hoặc nhãn dinh dưỡng", "EXIF", "GPS", "không lưu ảnh", "rút lại"):
        assert phrase in body["notice"]


async def test_give_and_revoke_consent(client):
    headers = await login(client)
    given = (await client.put(URL, json={"consent": True}, headers=headers)).json()
    assert given["consented"] is True and given["consented_at"]
    assert (await client.get(URL, headers=headers)).json()["consented"] is True
    revoked = await client.delete(URL, headers=headers)
    assert revoked.status_code == 200 and revoked.json()["consented"] is False
    assert (await client.get(URL, headers=headers)).json()["consented_at"] is None


@pytest.mark.parametrize("body", [{"consent": False}, {}, {"consent": "true"}, {"consent": 1},
                                  {"consent": True, "extra": 1}])
async def test_consent_must_be_literal_true(client, body):
    headers = await login(client)
    assert (await client.put(URL, json=body, headers=headers)).status_code == 422
    assert (await client.get(URL, headers=headers)).json()["consented"] is False


async def test_put_creates_profile_for_user_without_one(client, db_session):
    headers = await login(client)
    me = (await client.get("/api/v1/users/me", headers=headers)).json()
    await db_session.execute(delete(UserProfile).where(UserProfile.user_id == uuid.UUID(me["id"])))
    assert (await client.put(URL, json={"consent": True}, headers=headers)).json()["consented"] is True


async def test_remaining_reflects_reserved_scans(client, db_session):
    headers = await login(client)
    me = (await client.get("/api/v1/users/me", headers=headers)).json()
    await pq.reserve_scan(db_session, uuid.UUID(me["id"]), settings.MEAL_PHOTO_DAILY_LIMIT)
    body = (await client.get(URL, headers=headers)).json()
    assert body["used_today"] == 1 and body["remaining_today"] == settings.MEAL_PHOTO_DAILY_LIMIT - 1


async def test_meal_id_routes_still_work(client):
    """/photo-consent khai báo trước /{meal_id}: id lạ vẫn ra 404 như cũ."""
    headers = await login(client)
    assert (await client.delete(f"/api/v1/meals/{uuid.uuid4()}", headers=headers)).status_code == 404
