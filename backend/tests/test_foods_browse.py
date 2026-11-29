"""Tests GET /foods/browse: duyệt danh mục theo nhóm, chia trang (≤ 50), kèm danh sách nhóm, cần đăng nhập.

Phỏng theo Coxiety/FitAiHelper@4e8dafb (Hai Dong Nguyen). PostgreSQL THẬT, transaction tự rollback;
không kết nối được Postgres → SKIP.
"""
import uuid
from types import SimpleNamespace

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from core.config import settings
from models.food import Food
from services.foods.sources import ADMIN_MANUAL_ID

BROWSE_URL = "/api/v1/foods/browse"
GROUP = "Zqnhóm duyệt thử"


@pytest.fixture
async def client(async_client: AsyncClient) -> AsyncClient:
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    try:
        async with engine.connect():
            pass
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Không kết nối được PostgreSQL ({type(exc).__name__}) — bỏ qua test duyệt danh mục")
    finally:
        await engine.dispose()
    return async_client


@pytest.fixture
async def foods(db_session) -> SimpleNamespace:
    """Ba mục VN 2007 và một mục quản trị viên nhập, cùng một nhóm tên lạ (chỉ tồn tại trong transaction)."""
    def vn(code: int, name: str, search: str) -> Food:
        return Food(code=code, stt=code, name_vi=name, name_search=search, group_code=990, group_name=GROUP,
                    refuse_pct=0.0, source_page=1, energy_kcal=100.0, protein_g=1.0, fat_g=1.0,
                    carb_g=20.0, fiber_g=None)

    rows = {
        "a": vn(99901, "Zqduyệt A", "zqduyet a"),
        "b": vn(99902, "Zqduyệt B", "zqduyet b"),
        "c": vn(99903, "Zqduyệt C", "zqduyet c"),
        "adm": Food(source_id=ADMIN_MANUAL_ID, source_ref="ADM-99904", source_note="Nhãn sản phẩm thử",
                    name_vi="Zqduyệt quản trị", name_search="zqduyet quan tri", group_name=GROUP,
                    energy_kcal=250.0, protein_g=8.0, fat_g=5.0, carb_g=40.0, fiber_g=2.0),
    }
    db_session.add_all(rows.values())
    await db_session.flush()
    return SimpleNamespace(**rows)


async def login(client: AsyncClient) -> dict:
    email = f"browse_{uuid.uuid4().hex[:8]}@fitai.vn"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "Password@123"})
    res = await client.post("/api/v1/auth/login", data={"username": email, "password": "Password@123"},
                            headers={"Content-Type": "application/x-www-form-urlencoded"})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


async def test_browse_requires_login(client):
    assert (await client.get(BROWSE_URL)).status_code == 401


@pytest.mark.parametrize("params", [{"page_size": 51}, {"page_size": 0}, {"page": 0}, {"page": 10_001},
                                    {"group": "x" * 256}])
async def test_browse_rejects_bad_params(client, params):
    res = await client.get(BROWSE_URL, params=params, headers=await login(client))
    assert res.status_code == 422


async def test_browse_has_no_text_query(client, foods):
    """q không phải tham số của browse: bị bỏ qua, tìm theo tên đi qua GET /foods."""
    headers = await login(client)
    with_q = (await client.get(BROWSE_URL, params={"group": GROUP, "q": "không khớp gì"}, headers=headers)).json()
    assert with_q["total"] == 4


async def test_browse_filters_group_and_pages_without_overlap(client, foods):
    headers = await login(client)
    first = (await client.get(BROWSE_URL, params={"group": GROUP, "page_size": 2}, headers=headers)).json()
    second = (await client.get(BROWSE_URL, params={"group": f"  {GROUP} ", "page": 2, "page_size": 2},
                               headers=headers)).json()
    third = (await client.get(BROWSE_URL, params={"group": GROUP, "page": 3, "page_size": 2},
                              headers=headers)).json()

    assert (first["total"], first["page"], first["page_size"], first["has_more"]) == (4, 1, 2, True)
    assert second["group"] == GROUP and second["has_more"] is False
    assert third["items"] == [] and third["has_more"] is False
    ids = [i["id"] for i in first["items"] + second["items"]]
    assert len(ids) == len(set(ids)) == 4
    assert set(ids) == {foods.a.id, foods.b.id, foods.c.id, foods.adm.id}
    # VN 2007 trước, theo tên; mục quản trị viên (nguồn khác) sau cùng
    assert ids == [foods.a.id, foods.b.id, foods.c.id, foods.adm.id]
    assert all(i["group_name"] == GROUP and i["match"] == "browse" and i["is_suggestion"] is False
               for i in first["items"] + second["items"])


async def test_browse_items_carry_source_and_per_100g(client, foods):
    headers = await login(client)
    items = {i["id"]: i for i in (await client.get(BROWSE_URL, params={"group": GROUP},
                                                   headers=headers)).json()["items"]}
    vn = items[foods.a.id]
    assert vn["source"]["code"] == "VN2007" and vn["source"]["label"] == "VN 2007"
    assert vn["source"]["note"] is None
    assert vn["per_100g"] == {"energy_kcal": 100.0, "protein_g": 1.0, "fat_g": 1.0, "carb_g": 20.0,
                              "fiber_g": None}
    adm = items[foods.adm.id]
    assert adm["source"]["code"] == "ADMIN_MANUAL" and adm["source"]["ref"] == "ADM-99904"
    assert adm["source"]["note"] == "Nhãn sản phẩm thử"


async def test_browse_lists_groups_with_counts(client, foods):
    headers = await login(client)
    body = (await client.get(BROWSE_URL, params={"page_size": 1}, headers=headers)).json()
    groups = {g["name"]: g["count"] for g in body["groups"]}
    assert groups[GROUP] == 4
    assert "" not in groups
    assert body["group"] is None and body["total"] >= 4 and len(body["items"]) == 1


async def test_browse_unknown_group_is_empty(client, foods):
    headers = await login(client)
    body = (await client.get(BROWSE_URL, params={"group": "Zqnhóm không có"}, headers=headers)).json()
    assert (body["total"], body["items"], body["has_more"]) == (0, [], False)
    assert any(g["name"] == GROUP for g in body["groups"])


async def test_search_route_still_requires_q(client):
    """Thêm /browse không làm đổi GET /foods (vẫn bắt buộc q)."""
    assert (await client.get("/api/v1/foods", headers=await login(client))).status_code == 422
