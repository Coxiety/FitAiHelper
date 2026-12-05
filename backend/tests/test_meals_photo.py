import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from api.dependencies.auth import get_current_user
from main import app
from models.meal_log import MealType
from models.user import User
from services.meal_vision import (
    DetectedFoodItem,
    NutritionLabelInfo,
    VisionMealResult,
    analyze_meal_photo,
)


@pytest.mark.asyncio
async def test_analyze_photo_requires_auth(async_client):
    res = await async_client.post(
        "/api/v1/meals/analyze-smart",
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
            "/api/v1/meals/analyze-smart",
            files={"file": ("note.txt", b"hello", "text/plain")},
        )
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_analyze_photo_returns_matched_and_unmatched_items(async_client):
    fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.dev", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: fake_user
    mocked = VisionMealResult(
        photo_type="dish",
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
            "/api/v1/meals/analyze-smart",
            files={"file": ("lunch.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")},
            data={"caption": "1 đĩa cơm trưa"},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["photo_type"] == "dish"
    assert body["nutrition_label"] is None
    assert body["meal_type"] == "trua"
    assert body["total_kcal"] == 234.0
    assert len(body["items"]) == 2
    assert body["items"][0]["food_id"] == 12
    assert body["items"][1]["matched"] is False


@pytest.mark.asyncio
async def test_analyze_photo_detects_nutrition_label_via_vision():
    fake_llm_resp = SimpleNamespace(
        content=(
            '{"photo_type": "nutrition_label", "nutrition_label": '
            '{"product_name": "Sữa tươi ít đường", "serving_size_text": "1 hộp 180ml", '
            '"serving_grams": 180, "energy_kcal": 112.0, "protein_g": 5.4, '
            '"fat_g": 5.8, "carb_g": 9.6, "fiber_g": null}, '
            '"items": [], "notes": "Đọc từ nhãn dinh dưỡng hộp sữa."}'
        )
    )
    with (
        patch("services.meal_vision.settings.LLM_PROVIDER", "gemini"),
        patch("services.meal_vision.settings.GOOGLE_API_KEY", "test-key"),
        patch("services.meal_vision.ChatGoogleGenerativeAI") as mock_llm_cls,
    ):
        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(return_value=fake_llm_resp)
        mock_llm_cls.return_value = mock_llm

        result = await analyze_meal_photo(db=MagicMock(), image_bytes=b"img", mime_type="image/jpeg")

    assert result.photo_type == "nutrition_label"
    assert result.items == []
    assert result.nutrition_label is not None
    assert result.nutrition_label.product_name == "Sữa tươi ít đường"
    assert result.nutrition_label.serving_grams == 180.0
    assert result.nutrition_label.energy_kcal == 112.0
    assert result.nutrition_label.fiber_g is None
    assert "Nutrition Facts" in result.disclaimer


@pytest.mark.asyncio
async def test_analyze_photo_endpoint_returns_nutrition_label(async_client):
    fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.dev", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: fake_user
    mocked = VisionMealResult(
        photo_type="nutrition_label",
        meal_type=MealType.PHU,
        items=[],
        nutrition_label=NutritionLabelInfo(
            product_name="Thanh Protein",
            serving_size_text="1 thanh (60g)",
            serving_grams=60.0,
            energy_kcal=210.0,
            protein_g=20.0,
            fat_g=7.0,
            carb_g=18.0,
            fiber_g=4.0,
        ),
        notes="Thanh protein giàu đạm.",
    )
    with patch("api.routers.meals.analyze_meal_photo", AsyncMock(return_value=mocked)):
        res = await async_client.post(
            "/api/v1/meals/analyze-smart",
            files={"file": ("label.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["photo_type"] == "nutrition_label"
    assert body["nutrition_label"]["product_name"] == "Thanh Protein"
    assert body["nutrition_label"]["energy_kcal"] == 210.0


@pytest.mark.asyncio
async def test_create_list_and_rescale_meal_from_nutrition_label(async_client, db_session):
    user = User(
        email=f"lbl_{uuid.uuid4().hex[:8]}@test.dev",
        hashed_password="not-needed",
        full_name="Label Tester",
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()
    app.dependency_overrides[get_current_user] = lambda: user

    create_res = await async_client.post(
        "/api/v1/meals/from-label",
        json={
            "name": "Sữa hạt óc chó",
            "unit": "ml",
            "basis": "per_serving",
            "serving_amount": 180,
            "serving_text": "1 hộp 180 ml",
            "grams": 180,
            "meal_type": "phu",
            "nutrients": {
                "energy_kcal": 110,
                "protein_g": 4.0,
                "fat_g": 6.0,
                "carb_g": 10.0,
                "fiber_g": 1.2,
            },
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["food_id"] is None
    assert created["food_name"] == "Sữa hạt óc chó"
    assert created["energy_kcal"] == 110.0

    # List today's meals includes the label item
    list_res = await async_client.get(f"/api/v1/meals?date={created['eaten_on']}")
    assert list_res.status_code == 200
    phu_items = list_res.json()["meals"]["phu"]
    assert any(x["id"] == created["id"] and x["food_name"] == "Sữa hạt óc chó" for x in phu_items)

    # Rescale grams via PATCH updates macros proportionally
    patch_res = await async_client.patch(f"/api/v1/meals/{created['id']}", json={"grams": 90})
    assert patch_res.status_code == 200
    patched = patch_res.json()
    assert patched["grams"] == 90.0
    assert patched["energy_kcal"] == 55.0
    assert patched["protein_g"] == 2.0


@pytest.mark.asyncio
async def test_analyze_photo_detects_weight_scale_and_converts_lb():
    fake_llm_resp = SimpleNamespace(
        content=(
            '{"photo_type": "weight_scale", '
            '"scale_reading": {"value": 140.0, "unit": "lb"}, '
            '"nutrition_label": null, "items": [], '
            '"notes": "Đọc màn hình cân: 140.0 lb."}'
        )
    )
    with (
        patch("services.meal_vision.settings.LLM_PROVIDER", "gemini"),
        patch("services.meal_vision.settings.GOOGLE_API_KEY", "test-key"),
        patch("services.meal_vision.ChatGoogleGenerativeAI") as mock_llm_cls,
    ):
        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(return_value=fake_llm_resp)
        mock_llm_cls.return_value = mock_llm

        result = await analyze_meal_photo(db=MagicMock(), image_bytes=b"img", mime_type="image/jpeg")

    assert result.photo_type == "weight_scale"
    assert result.scale_reading is not None
    assert result.scale_reading.raw_value == 140.0
    assert result.scale_reading.unit == "lb"
    assert result.scale_reading.weight_kg == 63.5
    assert "cân nặng" in result.disclaimer.lower()


@pytest.mark.asyncio
async def test_analyze_photo_endpoint_returns_weight_scale(async_client):
    from services.meal_vision import ScaleReadingInfo

    fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.dev", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: fake_user
    mocked = VisionMealResult(
        photo_type="weight_scale",
        meal_type=MealType.SANG,
        items=[],
        scale_reading=ScaleReadingInfo(weight_kg=64.2, raw_value=64.2, unit="kg"),
        notes="Cân điện tử hiển thị 64.2 kg.",
    )
    with patch("api.routers.meals.analyze_meal_photo", AsyncMock(return_value=mocked)):
        res = await async_client.post(
            "/api/v1/meals/analyze-smart",
            files={"file": ("scale.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["photo_type"] == "weight_scale"
    assert body["scale_reading"]["weight_kg"] == 64.2
    assert body["scale_reading"]["unit"] == "kg"
