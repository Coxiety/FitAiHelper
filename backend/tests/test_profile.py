"""Tests cho GET /profile và PUT /profile."""
import uuid
from datetime import timedelta

import pytest
from httpx import AsyncClient

from services import meals as meal_service

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
PROFILE_URL = "/api/v1/profile"


# ── Helpers ──────────────────────────────────────────────────────────────────
async def register_and_login(client: AsyncClient, suffix: str) -> str:
    """Đăng ký + đăng nhập → trả access_token."""
    await client.post(
        REGISTER_URL,
        json={"email": f"prof{suffix}@fitai.vn", "password": "Test@1234"},
    )
    res = await client.post(
        LOGIN_URL,
        data={"username": f"prof{suffix}@fitai.vn", "password": "Test@1234"},
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    return res.json()["access_token"]


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# ── GET /profile ──────────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_get_profile_unauthenticated(async_client: AsyncClient):
    """/profile khi chưa đăng nhập → 401."""
    res = await async_client.get(PROFILE_URL)
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_get_profile_empty_after_register(async_client: AsyncClient):
    """Sau đăng ký: GET /profile trả hồ sơ rỗng, is_complete = False."""
    token = await register_and_login(async_client, "_get1")
    res = await async_client.get(PROFILE_URL, headers=auth_headers(token))
    assert res.status_code == 200
    body = res.json()
    assert body["is_complete"] is False
    assert body["age"] is None


# ── PUT /profile ──────────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_update_profile_success(async_client: AsyncClient):
    """Cập nhật hồ sơ đầy đủ → is_complete = True."""
    token = await register_and_login(async_client, "_put1")
    payload = {
        "age": 25,
        "gender": "male",
        "height_cm": 175.0,
        "weight_kg": 70.0,
        "activity_level": "moderate",
        "fitness_goal": "weight_loss",
        "dietary_restrictions": "Không ăn hải sản",
    }
    res = await async_client.put(PROFILE_URL, json=payload, headers=auth_headers(token))
    assert res.status_code == 200
    body = res.json()
    assert body["age"] == 25
    assert body["gender"] == "male"
    assert body["height_cm"] == 175.0
    assert body["is_complete"] is True


@pytest.mark.asyncio
async def test_update_profile_unauthenticated(async_client: AsyncClient):
    """/profile PUT không có token → 401."""
    res = await async_client.put(PROFILE_URL, json={"age": 25})
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_update_profile_age_out_of_range(async_client: AsyncClient):
    """Tuổi ngoài khoảng [13, 100] → 422."""
    token = await register_and_login(async_client, "_val1")
    res = await async_client.put(
        PROFILE_URL, json={"age": 5}, headers=auth_headers(token)
    )
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_update_profile_height_out_of_range(async_client: AsyncClient):
    """Chiều cao ngoài khoảng [100, 250] cm → 422."""
    token = await register_and_login(async_client, "_val2")
    res = await async_client.put(
        PROFILE_URL, json={"height_cm": 50.0}, headers=auth_headers(token)
    )
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_update_profile_weight_out_of_range(async_client: AsyncClient):
    """Cân nặng ngoài khoảng [20, 300] kg → 422."""
    token = await register_and_login(async_client, "_val3")
    res = await async_client.put(
        PROFILE_URL, json={"weight_kg": 5.0}, headers=auth_headers(token)
    )
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_update_profile_invalid_activity_level(async_client: AsyncClient):
    """activity_level không hợp lệ → 422."""
    token = await register_and_login(async_client, "_val4")
    res = await async_client.put(
        PROFILE_URL, json={"activity_level": "super_athlete"}, headers=auth_headers(token)
    )
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_profile_isolation_user_a_cannot_read_user_b(async_client: AsyncClient):
    """
    User A dùng JWT của mình chỉ đọc được profile của A.
    User A không có cách nào truyền user_id của B vào /profile.
    (Profile luôn lấy từ JWT, không nhận id từ client)
    """
    token_a = await register_and_login(async_client, "_iso_a")
    token_b = await register_and_login(async_client, "_iso_b")

    # Cập nhật profile B
    await async_client.put(
        PROFILE_URL,
        json={"age": 99, "gender": "female"},
        headers=auth_headers(token_b),
    )

    # User A đọc profile → phải là profile của A (age=None), không phải B (age=99)
    res = await async_client.get(PROFILE_URL, headers=auth_headers(token_a))
    assert res.status_code == 200
    assert res.json()["age"] is None  # A chưa cập nhật, không thấy data của B


@pytest.mark.asyncio
async def test_profile_partial_update_keeps_existing(async_client: AsyncClient):
    """PUT với một số trường không gửi → trường cũ không bị xóa (exclude_unset)."""
    token = await register_and_login(async_client, "_partial")

    # Lần 1: cập nhật age
    await async_client.put(PROFILE_URL, json={"age": 30}, headers=auth_headers(token))

    # Lần 2: chỉ cập nhật weight_kg, age phải vẫn là 30
    res = await async_client.put(
        PROFILE_URL, json={"weight_kg": 65.0}, headers=auth_headers(token)
    )
    assert res.status_code == 200
    body = res.json()
    assert body["age"] == 30
    assert body["weight_kg"] == 65.0


# ── Cân nặng hồ sơ → lần đo cân nặng (body-metrics) ───────────────────────────
BODY_URL = "/api/v1/body-metrics"


async def _weights(client: AsyncClient, token: str) -> list[tuple[str, float]]:
    res = await client.get(BODY_URL, headers=auth_headers(token))
    assert res.status_code == 200, res.text
    return [(m["measured_on"], m["weight_kg"]) for m in res.json()["items"]]


@pytest.mark.asyncio
async def test_profile_weight_becomes_first_body_metric_without_duplicates(async_client: AsyncClient):
    """Onboarding nhập cân nặng → có 1 lần đo; gửi lại cùng cân nặng không tạo thêm; đổi cân nặng trong ngày
    thì cập nhật đúng bản ghi hôm nay (vẫn 1 bản ghi)."""
    token = await register_and_login(async_client, f"_bm{uuid.uuid4().hex[:6]}")
    h = auth_headers(token)
    assert await _weights(async_client, token) == []

    res = await async_client.put(PROFILE_URL, json={"age": 25, "weight_kg": 80.0}, headers=h)
    assert res.status_code == 200, res.text
    first = await _weights(async_client, token)
    assert len(first) == 1 and first[0][1] == 80.0

    for payload in ({"weight_kg": 80.0}, {"age": 26, "weight_kg": 80.0}, {"age": 27}):
        assert (await async_client.put(PROFILE_URL, json=payload, headers=h)).status_code == 200
    assert await _weights(async_client, token) == first

    assert (await async_client.put(PROFILE_URL, json={"weight_kg": 79.5}, headers=h)).status_code == 200
    assert await _weights(async_client, token) == [(first[0][0], 79.5)]


@pytest.mark.asyncio
async def test_profile_weight_compares_with_latest_existing_metric(async_client: AsyncClient):
    """Đã có lần đo từ trước: cùng cân nặng thì không ghi; khác thì thêm lần đo cho hôm nay."""
    token = await register_and_login(async_client, f"_bm{uuid.uuid4().hex[:6]}")
    h = auth_headers(token)
    earlier = (meal_service.today_vn() - timedelta(days=3)).isoformat()
    res = await async_client.post(BODY_URL, headers=h, json={"measured_on": earlier, "weight_kg": 72.0})
    assert res.status_code in (200, 201), res.text

    assert (await async_client.put(PROFILE_URL, json={"weight_kg": 72.0}, headers=h)).status_code == 200
    assert await _weights(async_client, token) == [(earlier, 72.0)]

    assert (await async_client.put(PROFILE_URL, json={"weight_kg": 71.0}, headers=h)).status_code == 200
    assert await _weights(async_client, token) == [(earlier, 72.0), (meal_service.today_vn().isoformat(), 71.0)]
