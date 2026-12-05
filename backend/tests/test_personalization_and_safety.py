"""Tests cho cảnh báo dị ứng/thói quen ăn uống theo thời gian thực và cá nhân hóa thiết bị + thay thế bài tập."""
from __future__ import annotations

import uuid
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from api.dependencies.auth import get_current_user
from main import app
from models.meal_log import MealLog, MealType
from models.profile import EQUIPMENT_CODES, UserProfile
from models.user import User
from services.ai_agents.fitness_advisor import AgentToolContext, build_system_prompt, build_tools
from services.health_rules import (
    contextual_meal_warnings,
    dietary_allergen_warnings,
    eating_habit_warnings,
)
from services.meals import summarize
from services.training.personalization import (
    BEGINNER,
    CURATED_EXERCISES,
    INTERMEDIATE,
    build_daily_workout_plan,
    detect_equipment_from_text,
    expand_accessible_equipment,
    filter_safe_exercises,
)


# ── 1. Cảnh báo Dị ứng & Thói quen Ăn uống Cá nhân hóa ─────────────────────────
def test_dietary_allergen_warnings_detect_matches_without_false_positives():
    hits = dietary_allergen_warnings("Dị ứng hải sản, lạc", ["Tôm biển hấp", "Cơm trắng"])
    assert len(hits) == 1
    assert hits[0]["id"] == "allergy_conflict"
    assert "Tôm biển hấp" in hits[0]["message"]
    assert "Cơm trắng" not in hits[0]["message"]

    safe = dietary_allergen_warnings("Dị ứng hải sản, lạc", ["Cơm trắng", "Ức gà luộc"])
    assert safe == []


def test_eating_habit_warnings_trigger_for_conditions_and_macro_surplus():
    target = {"energy_kcal": 2000.0, "protein_g": 140.0, "fat_g": 55.0, "carb_g": 235.0}
    eaten = {"energy_kcal": 2500.0, "protein_g": 120.0, "fat_g": 70.0, "carb_g": 290.0, "fiber_g": 10.0}

    warnings = eating_habit_warnings(
        ["cardiovascular", "metabolic"],
        eaten,
        target,
        ["Cá kho mặn", "Xúc xích rán"],
        entries_count=3,
    )
    ids = {w["id"] for w in warnings}
    assert {"habit_high_sodium", "habit_high_fat", "habit_high_carb", "habit_calorie_surplus"} <= ids


def test_summarize_combines_remaining_and_contextual_safety_warnings():
    meals = [
        MealLog(
            user_id=uuid.uuid4(),
            food_id=1,
            eaten_on=date(2026, 12, 2),
            meal_type=MealType.TRUA,
            grams=200.0,
            energy_kcal=600.0,
            protein_g=40.0,
            fat_g=20.0,
            carb_g=60.0,
            fiber_g=2.0,
        )
    ]
    metrics = {
        "is_complete": True,
        "missing_fields": [],
        "target_calories": 2000,
        "protein_g": 150,
        "fat_g": 55,
        "carb_g": 225,
        "health_warnings": contextual_meal_warnings(["hypertension"], None, None, None, ()),
    }
    res = summarize(
        meals,
        metrics,
        date(2026, 12, 2),
        food_names=["Tôm biển rang muối"],
        conditions=["hypertension"],
        dietary_restrictions="Không ăn hải sản",
    )
    assert res["remaining"]["energy_kcal"] == 1400.0
    ids = {w["id"] for w in res["health_warnings"]}
    assert {"allergy_conflict", "habit_high_sodium", "salt"} <= ids


# ── 2. Nhận diện Thiết bị & Thay thế Bài tập An toàn ──────────────────────────
def test_detect_equipment_from_vietnamese_and_english_prompts():
    assert set(detect_equipment_from_text("Nhà mình chỉ có thảm tập yoga và hai quả tạ đơn")) == {"mat", "dumbbells"}
    assert detect_equipment_from_text("Tập ở nhà không có dụng cụ gì hết") == ["bodyweight"]
    assert detect_equipment_from_text("Tôi đi phòng gym có dây kháng lực") == ["gym_full", "resistance_bands"]
    assert "kettlebell" in detect_equipment_from_text("Có tạ ấm 12kg")
    assert set(detect_equipment_from_text("Tập tạ đòn")) == {"gym_full"}


def test_filter_safe_exercises_blocks_unsafe_movements_for_medical_conditions():
    acc = expand_accessible_equipment(["dumbbells", "mat", "kettlebell"])

    msk_ex, msk_notes = filter_safe_exercises(
        accessible_equipment=acc,
        max_level=BEGINNER,
        conditions=["musculoskeletal"],
    )
    msk_ids = {e.id for e in msk_ex}
    assert "jump_squat" not in msk_ids and "burpee" not in msk_ids and "kb_swing" not in msk_ids
    assert {"chair_squat", "bird_dog", "dead_bug", "db_floor_press"} <= msk_ids
    assert any("cột sống" in n or "bật nhảy" in n for n in msk_notes)

    cardio_ex, cardio_notes = filter_safe_exercises(
        accessible_equipment=acc,
        max_level=INTERMEDIATE,
        conditions=["cardiovascular", "hypertension"],
    )
    cardio_ids = {e.id for e in cardio_ex}
    assert "burpee" not in cardio_ids and "jump_squat" not in cardio_ids
    assert "march_in_place" in cardio_ids
    assert any("cường độ" in n for n in cardio_notes)


def test_personalize_training_tool_wired_only_when_provided_and_prompt_updated():
    assert len(build_tools(AgentToolContext())) == 7
    ctx = AgentToolContext(personalize_training=AsyncMock(return_value={"compatible_exercises": []}))
    names = {t.name for t in build_tools(ctx)}
    assert "personalize_training" in names

    prompt = build_system_prompt(
        {
            "age": 30,
            "gender": "male",
            "height_cm": 175,
            "weight_kg": 72,
            "activity_level": "moderate",
            "fitness_goal": "muscle_gain",
            "available_equipment": ["Tạ đơn (Dumbbells)", "Thảm tập"],
        }
    )
    assert "Thiết bị tập hiện có: Tạ đơn (Dumbbells), Thảm tập" in prompt
    assert "personalize_training" in prompt


@pytest.mark.asyncio
async def test_profile_available_equipment_and_personalize_endpoint(async_client, db_session):
    user = User(email=f"eq_{uuid.uuid4().hex[:8]}@test.dev", hashed_password="x", is_active=True)
    db_session.add(user)
    await db_session.flush()
    profile = UserProfile(user_id=user.id, age=28, gender="female", height_cm=162.0, weight_kg=56.0,
                          activity_level="light", fitness_goal="weight_loss", medical_conditions=[])
    db_session.add(profile)
    await db_session.flush()
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=user.id, email=user.email, is_active=True)

    try:
        bad = await async_client.put("/api/v1/profile", json={"available_equipment": ["invalid_gear"]})
        assert bad.status_code == 422

        ok = await async_client.put("/api/v1/profile", json={"available_equipment": ["dumbbells", "mat"]})
        assert ok.status_code == 200
        assert ok.json()["available_equipment"] == ["dumbbells", "mat"]
        assert set(EQUIPMENT_CODES) >= {"dumbbells", "mat", "bodyweight", "gym_full"}

        res = await async_client.get(
            "/api/v1/training/personalize",
            params={"equipment_text": "thêm dây kháng lực", "feedback_text": "squat hơi đau gối", "save_equipment": "true"},
        )
        assert res.status_code == 200
        data = res.json()
        assert any("Dây kháng lực" in eq for eq in data["profile_equipment"])
        assert any(ex["pattern"] == "squat" for ex in data["compatible_exercises"])
    finally:
        app.dependency_overrides.clear()


def test_fundamental_catalog_and_daily_plan_adapt_to_profile():
    catalog_ids = {ex.id for ex in CURATED_EXERCISES}
    required_ids = {
        "pushup",
        "pull_up",
        "bw_squat",
        "lunge",
        "dip",
        "plank",
        "barbell_bench_press",
        "deadlift",
        "lat_pulldown",
        "db_curl",
        "overhead_triceps_ext",
    }
    assert required_ids.issubset(catalog_ids)

    senior_profile = SimpleNamespace(
        age=64,
        height_cm=165.0,
        weight_kg=88.0,  # BMI > 30
        activity_level="light",
        fitness_goal="general",
        medical_conditions=["musculoskeletal", "hypertension"],
        available_equipment=["bodyweight", "mat"],
    )
    senior_plan = build_daily_workout_plan(senior_profile, focus="auto")
    assert senior_plan["recommended_level"] == BEGINNER
    assert senior_plan["recommended_exercise_count"] <= 4
    assert senior_plan["safety_restrictions"]
    # Bài tác động mạnh hay tải cột sống nặng phải được lọc khỏi gợi ý người cao tuổi có bệnh khớp
    assert all(ex["impact"] != "high" for ex in senior_plan["recommended_exercises"])

    hypertrophy_profile = SimpleNamespace(
        age=26,
        height_cm=176.0,
        weight_kg=72.0,
        activity_level="active",
        fitness_goal="muscle_gain",
        medical_conditions=[],
        available_equipment=["gym_full", "dumbbells"],
    )
    weights_plan = build_daily_workout_plan(hypertrophy_profile, focus="weights")
    assert weights_plan["recommended_level"] == INTERMEDIATE
    assert weights_plan["recommended_exercise_count"] >= 4
    assert weights_plan["recommended_duration_min"] >= 25
    assert any(
        ex["id"] in {"barbell_bench_press", "deadlift", "lat_pulldown", "db_curl", "overhead_triceps_ext"}
        for ex in weights_plan["recommended_exercises"]
    )
    assert weights_plan["primary_muscles"]


@pytest.mark.asyncio
async def test_daily_plan_api_and_workout_log_muscle_groups(async_client, db_session):
    user = User(email=f"plan_{uuid.uuid4().hex[:8]}@test.dev", hashed_password="x", is_active=True)
    db_session.add(user)
    await db_session.flush()
    profile = UserProfile(
        user_id=user.id,
        age=27,
        gender="male",
        height_cm=175.0,
        weight_kg=70.0,
        activity_level="moderate",
        fitness_goal="muscle_gain",
        medical_conditions=[],
        available_equipment=["bodyweight", "dumbbells", "gym_full"],
    )
    db_session.add(profile)
    await db_session.flush()
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=user.id, email=user.email, is_active=True)

    try:
        plan_res = await async_client.get("/api/v1/training/daily-plan", params={"focus": "calisthenics"})
        assert plan_res.status_code == 200
        plan_data = plan_res.json()
        assert plan_data["recommended_exercise_count"] >= 3
        assert len(plan_data["recommended_exercises"]) >= 3
        assert len(plan_data["all_exercises"]) >= 15
        assert "chest" in plan_data["muscle_labels"]

        # Lưu buổi tập có chọn sẵn muscle_groups
        explicit_log = await async_client.post(
            "/api/v1/training/logs",
            json={
                "activity_name": "Calisthenics thân trên (Push-up & Dip)",
                "duration_min": 32,
                "category": "strength",
                "intensity": "moderate",
                "muscle_groups": ["chest", "triceps", "shoulders", "abs"],
            },
        )
        assert explicit_log.status_code == 201
        assert explicit_log.json()["muscle_groups"] == ["chest", "triceps", "shoulders", "abs"]

        # Lưu buổi tập không truyền muscle_groups -> backend tự suy luận từ tên bài
        inferred_log = await async_client.post(
            "/api/v1/training/logs",
            json={
                "activity_name": "Squat, Lunge & Glute Bridge",
                "duration_min": 25,
                "category": "strength",
                "intensity": "moderate",
            },
        )
        assert inferred_log.status_code == 201
        inferred_muscles = set(inferred_log.json()["muscle_groups"])
        assert {"quads", "glutes"}.issubset(inferred_muscles)

        # Kiểm tra calendar trong tháng hiện tại + đánh dấu ngày hôm qua -> streak = 2
        from datetime import timedelta
        from services.meals import today_vn

        today = today_vn()
        yesterday = today - timedelta(days=1)
        prev_log = await async_client.post(
            "/api/v1/training/logs",
            json={
                "activity_name": "Pull-up & Plank",
                "duration_min": 20,
                "category": "strength",
                "intensity": "moderate",
                "trained_on": yesterday.isoformat(),
            },
        )
        assert prev_log.status_code == 201

        bad_cal = await async_client.get("/api/v1/training/calendar", params={"month": "bad"})
        assert bad_cal.status_code == 422

        cal_res = await async_client.get(
            "/api/v1/training/calendar",
            params={"month": today.strftime("%Y-%m")},
        )
        assert cal_res.status_code == 200
        cal = cal_res.json()
        assert cal["month"] == today.strftime("%Y-%m")
        assert cal["current_streak_days"] >= 2
        today_entry = next((d for d in cal["days"] if d["date"] == today.isoformat()), None)
        assert today_entry is not None
        assert today_entry["sessions_count"] == 2
        assert today_entry["total_minutes"] == 57
        assert "chest" in today_entry["muscle_groups"]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_ai_hidden_allergen_and_habit_warnings_with_cache_and_fallback(monkeypatch):
    from services import meal_safety_ai

    meal_safety_ai.clear_ai_safety_cache()
    calls = 0

    class _FakeLLM:
        async def ainvoke(self, _messages):
            nonlocal calls
            calls += 1
            return SimpleNamespace(
                content=(
                    '```json\n'
                    '{"allergen_suspects": [{"food": "Lẩu Thái", "reason": "thường nấu với tôm, mực, nước mắm"}], '
                    '"habit_suspects": [{"food": "Lẩu Thái", "code": "hypertension", "reason": "nước lẩu thường nhiều muối"}]}\n'
                    '```'
                )
            )

    monkeypatch.setattr(meal_safety_ai, "has_llm_credentials", lambda: True)
    monkeypatch.setattr(meal_safety_ai, "build_chat_llm", lambda **_: _FakeLLM())

    warnings = await meal_safety_ai.contextual_meal_warnings_with_ai(
        ["hypertension"],
        "Dị ứng hải sản",
        {"energy_kcal": 650, "protein_g": 30, "fat_g": 20, "carb_g": 60},
        {"energy_kcal": 2000, "protein_g": 120, "fat_g": 60, "carb_g": 220},
        ["Lẩu Thái", "Cơm trắng"],
        entries_count=2,
    )
    ids = {w["id"] for w in warnings}
    assert "ai_allergy_suspect" in ids
    assert "ai_habit_suspect" in ids
    assert "salt" in ids
    assert calls == 1

    # Lần 2 cùng bộ món + dị ứng -> trúng cache, không gọi lại LLM
    warnings_cached = await meal_safety_ai.contextual_meal_warnings_with_ai(
        ["hypertension"],
        "Dị ứng hải sản",
        {"energy_kcal": 650, "protein_g": 30, "fat_g": 20, "carb_g": 60},
        {"energy_kcal": 2000, "protein_g": 120, "fat_g": 60, "carb_g": 220},
        ["Lẩu Thái", "Cơm trắng"],
        entries_count=2,
    )
    assert calls == 1
    assert {w["id"] for w in warnings_cached} == ids

    # Khi LLM lỗi -> tự fallback về cảnh báo rule-based, không throw
    meal_safety_ai.clear_ai_safety_cache()

    class _BrokenLLM:
        async def ainvoke(self, _messages):
            raise RuntimeError("provider down")

    monkeypatch.setattr(meal_safety_ai, "build_chat_llm", lambda **_: _BrokenLLM())
    fallback_warnings = await meal_safety_ai.contextual_meal_warnings_with_ai(
        ["hypertension"],
        "Dị ứng hải sản",
        {"energy_kcal": 650, "protein_g": 30, "fat_g": 20, "carb_g": 60},
        {"energy_kcal": 2000, "protein_g": 120, "fat_g": 60, "carb_g": 220},
        ["Lẩu Thái", "Cơm trắng"],
        entries_count=2,
    )
    assert "salt" in {w["id"] for w in fallback_warnings}
    meal_safety_ai.clear_ai_safety_cache()


@pytest.mark.asyncio
async def test_meals_summary_api_triggers_ai_for_hidden_allergen(async_client, db_session, monkeypatch):
    from services import meal_safety_ai
    from services.meals import today_vn

    meal_safety_ai.clear_ai_safety_cache()
    user = User(email=f"aisafe_{uuid.uuid4().hex[:8]}@test.dev", hashed_password="x", is_active=True)
    db_session.add(user)
    await db_session.flush()
    profile = UserProfile(
        user_id=user.id,
        age=26,
        gender="male",
        height_cm=172.0,
        weight_kg=66.0,
        activity_level="moderate",
        fitness_goal="maintenance",
        medical_conditions=[],
        dietary_restrictions="Dị ứng hải sản",
    )
    db_session.add(profile)
    db_session.add(
        MealLog(
            user_id=user.id,
            eaten_on=today_vn(),
            meal_type=MealType.TRUA,
            grams=400.0,
            label_name="Lẩu Thái",
            label_unit="g",
            label_energy_kcal_100=130.0,
            energy_kcal=520.0,
            protein_g=28.0,
            fat_g=18.0,
            carb_g=45.0,
        )
    )
    await db_session.flush()
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=user.id, email=user.email, is_active=True)

    class _FakeLLM:
        async def ainvoke(self, _messages):
            return SimpleNamespace(
                content='{"allergen_suspects": [{"food": "Lẩu Thái", "reason": "thường nấu với tôm, mực, nước mắm"}], "habit_suspects": []}'
            )

    monkeypatch.setattr(meal_safety_ai, "has_llm_credentials", lambda: True)
    monkeypatch.setattr(meal_safety_ai, "build_chat_llm", lambda **_: _FakeLLM())

    try:
        res = await async_client.get("/api/v1/meals/summary")
        assert res.status_code == 200
        data = res.json()
        ai_warn = next((w for w in data["health_warnings"] if w["id"] == "ai_allergy_suspect"), None)
        assert ai_warn is not None
        assert "Lẩu Thái" in ai_warn["message"]
        assert ai_warn["source_short"] == "Phân tích AI FitAI"
    finally:
        app.dependency_overrides.clear()
        meal_safety_ai.clear_ai_safety_cache()


def test_dietary_no_false_positive_coffee_tomato_avocado_and_seafish_vs_riverfish():
    """Đảm bảo Cà phê sữa/Cà chua/Bơ không nhầm thành cá/bò; cá biển thuộc hải sản còn cá sông thì không."""
    # Không cảnh báo nhầm khi dị ứng cá / dị ứng bò
    assert dietary_allergen_warnings("Dị ứng cá", ["Cà phê sữa", "Cà chua bi", "Cà tím nướng", "Cà ri gà"]) == []
    assert dietary_allergen_warnings("Dị ứng bò", ["Bơ dầm sữa", "Sinh tố bơ", "Bơ đậu phộng"]) == []

    # Dị ứng hải sản: cá biển BẮT, cá sông KHÔNG bắt
    seafood_sea_fish = dietary_allergen_warnings("Dị ứng hải sản", ["Cá hồi nướng", "Cá ngừ đại dương"])
    assert len(seafood_sea_fish) == 1
    assert "Cá hồi nướng" in seafood_sea_fish[0]["message"]
    assert "Cá ngừ đại dương" in seafood_sea_fish[0]["message"]

    assert dietary_allergen_warnings("Dị ứng hải sản", ["Cá rô kho tộ", "Canh chua cá lóc", "Cá chép om dưa"]) == []

    # Dị ứng cá: bắt cả cá biển lẫn cá sông
    fish_both = dietary_allergen_warnings("Dị ứng cá", ["Cá hồi nướng", "Cá rô kho tộ"])
    assert len(fish_both) == 1
    assert "Cá hồi nướng" in fish_both[0]["message"]
    assert "Cá rô kho tộ" in fish_both[0]["message"]


@pytest.mark.asyncio
async def test_adaptive_db_persistence_for_hu_tieu_nam_vang(db_session, monkeypatch):
    """Món học được từ LLM (vd. Hủ tiếu Nam Vang) được lưu xuống PostgreSQL và dùng lại ổn định không cần gọi LLM."""
    from sqlalchemy import select
    from models.dish_safety_cache import DishSafetyCache
    from services import meal_safety_ai

    meal_safety_ai.clear_ai_safety_cache()
    llm_calls = 0

    class _FakeLLM:
        async def ainvoke(self, _messages):
            nonlocal llm_calls
            llm_calls += 1
            return SimpleNamespace(
                content=(
                    '{"dishes": [{"food": "Hủ tiếu Nam Vang", '
                    '"ingredients": ["tôm", "mực", "trứng cút", "nước dùng đậm"], '
                    '"allergen_tags": ["seafood", "egg"], "habit_tags": ["high_sodium"]}]}'
                )
            )

    monkeypatch.setattr(meal_safety_ai, "has_llm_credentials", lambda: True)
    monkeypatch.setattr(meal_safety_ai, "build_chat_llm", lambda **_: _FakeLLM())

    try:
        # Lần 1: Học món mới qua LLM (user chưa có bệnh nền -> chỉ cảnh báo dị ứng, vẫn lưu đủ habit_tags xuống DB)
        w1 = await meal_safety_ai.analyze_hidden_meal_risks(
            "Dị ứng hải sản",
            [],
            ["Hủ tiếu Nam Vang"],
            db=db_session,
        )
        assert llm_calls == 1
        assert {w["id"] for w in w1} == {"ai_allergy_suspect"}

        row = (
            await db_session.execute(
                select(DishSafetyCache).where(DishSafetyCache.display_name == "Hủ tiếu Nam Vang")
            )
        ).scalar_one_or_none()
        assert row is not None
        assert "seafood" in (row.allergen_tags or [])
        assert "high_sodium" in (row.habit_tags or [])

        # Xoá cache RAM và tắt LLM -> Lần 2 đọc trực tiếp từ PostgreSQL cho user tăng huyết áp -> đủ cả dị ứng + thói quen
        meal_safety_ai.clear_ai_safety_cache()
        monkeypatch.setattr(meal_safety_ai, "has_llm_credentials", lambda: False)

        w2 = await meal_safety_ai.analyze_hidden_meal_risks(
            "Dị ứng hải sản",
            ["hypertension"],
            ["Hủ tiếu Nam Vang"],
            db=db_session,
        )
        assert llm_calls == 1
        assert any(w["id"] == "ai_allergy_suspect" and "Hủ tiếu Nam Vang" in w["message"] for w in w2)
        assert any(w["id"] == "ai_habit_suspect" for w in w2)
    finally:
        meal_safety_ai.clear_ai_safety_cache()


def test_bge_m3_semantic_layer_matches_risk_and_skips_neutral(monkeypatch):
    """Tầng BAAI/bge-m3 so khớp vector ngữ nghĩa bắt đúng món ẩn hải sản nhưng bỏ qua đồ uống trung tính."""
    import numpy as np
    from services import meal_safety_ai

    meal_safety_ai.clear_ai_safety_cache()

    def _fake_encode(texts, _tok, _mod):
        # 4 chiều đơn vị: [hải sản, cá, sữa, trung tính]
        vecs = []
        for t in texts:
            low = t.lower()
            if "cà phê" in low or "nước lọc" in low or "cơm trắng" in low:
                v = np.array([0.05, 0.05, 0.25, 0.96], dtype=float)
            elif "hải sản" in low or "tôm" in low or "súp cua" in low or "ghẹ" in low:
                v = np.array([0.98, 0.15, 0.0, 0.05], dtype=float)
            elif "cá sông" in low or "cá rô" in low:
                v = np.array([0.1, 0.98, 0.0, 0.1], dtype=float)
            else:
                v = np.array([0.1, 0.1, 0.1, 0.98], dtype=float)
            vecs.append(v / np.linalg.norm(v))
        return np.vstack(vecs)

    monkeypatch.setattr(meal_safety_ai, "_get_bge_encoder", lambda: (object(), object(), _fake_encode))

    try:
        hits = meal_safety_ai._semantic_bge_matches("Dị ứng hải sản", ["Súp cua bể", "Cà phê sữa"])
        assert len(hits) == 1
        assert hits[0][0] == "Súp cua bể"
        assert "BGE-M3" in hits[0][1]
    finally:
        meal_safety_ai.clear_ai_safety_cache()
