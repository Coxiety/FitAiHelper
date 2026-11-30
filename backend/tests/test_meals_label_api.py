"""Lát H2: POST /meals/from-label — lưu món từ nhãn dinh dưỡng (người dùng đã xem và sửa).

Server quy đổi ra trên 100 g/ml và TỰ TÍNH số liệu phần ăn; client không gửi kcal của phần ăn. Không đụng bảng foods.
Transaction tự rollback; không gọi Gemini.
"""
import uuid
from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select

from models.food import Food
from models.meal_log import MealLog
from services import meals as meal_service
from tests.test_meals_api import MEALS_URL, client, require_postgres  # noqa: F401 — fixture dùng chung

LABEL_URL = f"{MEALS_URL}/from-label"


async def login(client: AsyncClient) -> dict:
    email = f"label_h2_{uuid.uuid4().hex[:8]}@fitai.vn"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "Password@123"})
    res = await client.post("/api/v1/auth/login", data={"username": email, "password": "Password@123"},
                            headers={"Content-Type": "application/x-www-form-urlencoded"})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def milk(**over) -> dict:
    """Sữa hộp: nhãn ghi trên 100 ml; uống 1 hộp 180 ml."""
    body = {"name": "Zq sữa tươi ít đường", "unit": "ml", "serving_text": "1 hộp 180 ml", "serving_amount": 180,
            "basis": "per_100", "nutrients": {"energy_kcal": 62, "protein_g": 3.0, "fat_g": 3.2, "carb_g": 4.8,
                                              "fiber_g": None},
            "grams": 180, "meal_type": "sang"}
    body.update(over)
    return body


def snack(**over) -> dict:
    """Snack: nhãn chỉ ghi theo khẩu phần 30 g; ăn 45 g."""
    body = {"name": "Zq bánh quy", "unit": "g", "serving_text": "1 gói 30 g", "serving_amount": 30,
            "basis": "per_serving", "nutrients": {"energy_kcal": 150, "protein_g": 2.1, "fat_g": 7.5, "carb_g": 18.9,
                                                  "fiber_g": 0.6},
            "grams": 45, "meal_type": "phu"}
    body.update(over)
    return body


async def test_save_per_100_ml_server_computes_portion(client, db_session):
    headers = await login(client)
    res = await client.post(LABEL_URL, headers=headers, json=milk())
    assert res.status_code == 201, res.text
    out = res.json()
    assert (out["source"], out["food_id"], out["unit"], out["serving_text"]) == ("label", None, "ml", "1 hộp 180 ml")
    assert out["food_name"] == "Zq sữa tươi ít đường" and out["carb_note"] == meal_service.LABEL_CARB_NOTE
    assert (out["energy_kcal"], out["protein_g"], out["fat_g"], out["carb_g"]) == (111.6, 5.4, 5.8, 8.6)
    assert out["fiber_g"] is None                                                   # nhãn không in → NULL, không 0
    assert out["eaten_on"] == meal_service.today_vn().isoformat()


async def test_save_per_serving_converts_to_per_100(client, db_session):
    headers = await login(client)
    out = (await client.post(LABEL_URL, headers=headers, json=snack())).json()
    assert (out["energy_kcal"], out["protein_g"], out["fat_g"], out["carb_g"], out["fiber_g"]) == (
        225.0, 3.1, 11.2, 28.4, 0.9)                                                # 3.15 → 3.1 (round như scale())
    row = await db_session.get(MealLog, uuid.UUID(out["id"]))
    assert (row.label_energy_kcal_100, row.label_protein_g_100, row.label_fat_g_100, row.label_carb_g_100,
            row.label_fiber_g_100) == (500.0, 7.0, 25.0, 63.0, 2.0)


async def test_saved_meal_in_list_summary_and_patch(client, db_session):
    headers = await login(client)
    out = (await client.post(LABEL_URL, headers=headers, json=milk())).json()
    sang = (await client.get(MEALS_URL, headers=headers)).json()["meals"]["sang"]
    assert [e["id"] for e in sang] == [out["id"]]
    summary = (await client.get(f"{MEALS_URL}/summary", headers=headers)).json()
    assert summary["eaten"]["energy_kcal"] == 111.6 and "carb theo nhãn" in summary["carb_note"]
    res = await client.patch(f"{MEALS_URL}/{out['id']}", headers=headers, json={"grams": 250})
    assert res.status_code == 200 and res.json()["energy_kcal"] == 155.0


async def test_other_user_cannot_touch_label_meal(client):
    owner, other = await login(client), await login(client)
    out = (await client.post(LABEL_URL, headers=owner, json=milk())).json()
    assert (await client.patch(f"{MEALS_URL}/{out['id']}", headers=other, json={"grams": 10})).status_code == 404
    assert (await client.delete(f"{MEALS_URL}/{out['id']}", headers=other)).status_code == 404
    assert (await client.get(MEALS_URL, headers=other)).json()["meals"]["sang"] == []


async def test_does_not_add_to_foods(client, db_session):
    headers = await login(client)
    before = (await db_session.execute(select(func.count()).select_from(Food))).scalar_one()
    assert (await client.post(LABEL_URL, headers=headers, json=snack())).status_code == 201
    assert (await db_session.execute(select(func.count()).select_from(Food))).scalar_one() == before


async def test_requires_login(client):
    assert (await client.post(LABEL_URL, json=milk())).status_code == 401


@pytest.mark.parametrize("case,body", [
    ("khẩu phần thiếu số gam", snack(serving_amount=None)),
    ("thiếu kcal", milk(nutrients={"protein_g": 3.0})),
    ("kcal trống", milk(nutrients={"energy_kcal": None})),
    ("giá trị âm", milk(nutrients={"energy_kcal": 62, "fat_g": -1})),
    ("đơn vị lạ", milk(unit="kg")),
    ("tên chỉ có khoảng trắng", milk(name="   ")),
    ("tên không có chữ", milk(name="123")),
    ("tên quá dài", milk(name="a" * 201)),
    ("lượng ăn 0", milk(grams=0)),
    ("lượng ăn quá 5000", milk(grams=5001)),
    ("client gửi kcal của phần ăn", milk(energy_kcal=500)),
    ("client gửi food_id", milk(food_id=1)),
    ("basis lạ", milk(basis="per_cup")),
])
async def test_invalid_body_rejected(client, case, body):
    headers = await login(client)
    res = await client.post(LABEL_URL, headers=headers, json=body)
    assert res.status_code == 422, (case, res.text)
    assert (await client.get(MEALS_URL, headers=headers)).json()["meals"]["sang"] == []


@pytest.mark.parametrize("body,field", [
    (snack(nutrients={"energy_kcal": 150, "protein_g": 40}), "Chất đạm"),       # 133 g trên 100 g
    (snack(serving_amount=10), "Năng lượng"),                                     # 1500 kcal trên 100 g
    (milk(nutrients={"energy_kcal": 1200}), "Năng lượng"),
])
async def test_out_of_range_after_conversion_names_field(client, body, field):
    headers = await login(client)
    res = await client.post(LABEL_URL, headers=headers, json=body)
    assert res.status_code == 422 and field in res.json()["detail"], res.text


async def test_future_date_rejected_and_yesterday_ok(client):
    headers = await login(client)
    today = meal_service.today_vn()
    res = await client.post(LABEL_URL, headers=headers, json=milk(eaten_on=(today + timedelta(days=2)).isoformat()))
    assert res.status_code == 422 and "tương lai" in res.json()["detail"]
    res = await client.post(LABEL_URL, headers=headers, json=milk(eaten_on=(today - timedelta(days=1)).isoformat()))
    assert res.status_code == 201 and res.json()["eaten_on"] == (today - timedelta(days=1)).isoformat()


def test_label_per_100_pure():
    assert meal_service.label_per_100({"energy_kcal": 62, "protein_g": None}, "per_100", None) == {
        "energy_kcal": 62.0, "protein_g": None, "fat_g": None, "carb_g": None, "fiber_g": None}
    assert meal_service.label_per_100({"energy_kcal": 90}, "per_serving", 180)["energy_kcal"] == 50.0
    with pytest.raises(meal_service.LabelValueError):
        meal_service.label_per_100({"energy_kcal": 90}, "per_serving", None)
    with pytest.raises(meal_service.LabelValueError):
        meal_service.label_per_100({"energy_kcal": None}, "per_100", None)
