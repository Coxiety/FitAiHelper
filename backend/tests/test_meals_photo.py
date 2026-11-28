import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from api.dependencies.auth import get_current_user
from main import app
from models.meal_log import MealType
from services.meal_vision import DetectedFoodItem, VisionMealResult


@pytest.mark.asyncio
async def test_analyze_photo_requires_auth(async_client):
    res = await async_client.post(
        "/api/v1/meals/analyze-photo",
        files={"file": ("meal.jpg", b"fake-jpeg", "image/jpeg")},
    )
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_analyze_photo_rejects_non_image(async_client):
    fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.dev", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: fake_user
    fake_result = VisionMealResult(meal_type=MealType.TRUA, items=[])
    with patch("api.routers.meals.analyze_meal_photo", AsyncMock(return_value=fake_result)):
        res = await async_client.post(
            "/api/v1/meals/analyze-photo",
            files={"file": ("note.txt", b"hello", "text/plain")},
        )
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_analyze_photo_returns_matched_and_unmatched_items(async_client):
    fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.dev", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: fake_user
    mocked = VisionMealResult(
        meal_type=MealType.TRUA,
        items=[
            DetectedFoodItem(
                display_name="1 bát cơm trắng",
                query_vi="cơm trắng",
                grams=180.0,
                matched=True,
                food_id=12,
                food_name_vi="Cơm trắng",
                energy_kcal=234.0,
                protein_g=4.5,
                fat_g=0.5,
                carb_g=51.8,
            ),
            DetectedFoodItem(
                display_name="Món lạ",
                query_vi="món lạ",
                grams=100.0,
                matched=False,
                note="Chưa tìm thấy món khớp trong từ điển thực phẩm",
            ),
        ],
        notes="Bữa trưa cân đối.",
    )
    with patch("api.routers.meals.analyze_meal_photo", AsyncMock(return_value=mocked)):
        res = await async_client.post(
            "/api/v1/meals/analyze-photo",
            files={"file": ("lunch.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")},
            data={"caption": "1 đĩa cơm trưa"},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["meal_type"] == "trua"
    assert body["total_kcal"] == 234.0
    assert len(body["items"]) == 2
    assert body["items"][0]["food_id"] == 12
    assert body["items"][1]["matched"] is False
