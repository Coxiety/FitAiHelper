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


# ── Link "Xem hướng dẫn" (video_url) ─────────────────────────────────────────
def test_every_curated_exercise_has_youtube_link():
    from services.training.personalization import CURATED_EXERCISES, _exercise_out, exercise_video_url
    assert len(CURATED_EXERCISES) == 34
    for ex in CURATED_EXERCISES:
        url = exercise_video_url(ex)
        assert url.startswith("https://www.youtube.com/"), ex.id
        assert url.isascii() and " " not in url, ex.id          # đã mã hoá URL
        assert _exercise_out(ex)["video_url"] == url


def test_all_curated_exercises_have_distinct_youtube_watch_urls():
    """Cả 34 bài đều có video_url riêng (không dùng link tìm kiếm), dạng watch?v=, không trùng nhau. Không gọi mạng."""
    from services.training.personalization import CURATED_EXERCISES, exercise_video_url
    urls = [ex.video_url for ex in CURATED_EXERCISES]
    assert len(urls) == 34 and all(u.strip() for u in urls)
    assert all(u.startswith("https://www.youtube.com/watch?v=") for u in urls)
    assert len(set(urls)) == 34                                   # không trùng
    assert all(exercise_video_url(ex) == ex.video_url for ex in CURATED_EXERCISES)


def _fallback_exercise(name_vi: str, video_url: str = ""):
    """Bài tự tạo (không thuộc CURATED_EXERCISES) để kiểm đường dự phòng: link tìm kiếm khi không có video_url."""
    from services.training.personalization import BEGINNER, ExerciseOption
    return ExerciseOption("zq_test", name_vi, "push", BEGINNER, "bodyweight", "none", "low", False, "",
                          video_url=video_url)


def test_custom_video_url_is_used_as_is():
    from services.training.personalization import exercise_video_url
    ex = _fallback_exercise("Bài thử (có ngoặc)", video_url="https://www.youtube.com/watch?v=abc123XYZ_-")
    assert exercise_video_url(ex) == "https://www.youtube.com/watch?v=abc123XYZ_-"
    assert exercise_video_url(_fallback_exercise("Bài thử", video_url="   ")).startswith(
        "https://www.youtube.com/results?search_query=")         # chỉ khoảng trắng → coi như trống


def test_search_link_encodes_vietnamese_and_drops_parenthesis_part():
    """Đường dự phòng (bài không có video_url): link tìm kiếm YouTube."""
    from urllib.parse import parse_qs, urlsplit
    from services.training.personalization import exercise_video_url

    def query(name_vi: str) -> str:
        parts = urlsplit(exercise_video_url(_fallback_exercise(name_vi)))
        assert (parts.scheme, parts.netloc, parts.path) == ("https", "www.youtube.com", "/results")
        return parse_qs(parts.query)["search_query"][0]

    # Tên có ngoặc: chỉ lấy phần trước "(" đầu tiên
    assert query("Chống đẩy tựa tường / chống gối (Push-up nhẹ)") == \
        "Chống đẩy tựa tường / chống gối hướng dẫn đúng kỹ thuật"
    assert query("Plank (Giữ tấm ván ổn định cơ lõi)") == "Plank hướng dẫn đúng kỹ thuật"
    # Tên không có ngoặc: giữ nguyên cả tên; tên bắt đầu bằng "(" → dùng cả tên
    assert query("Cat-Cow & Thở chậm giãn cột sống") == "Cat-Cow & Thở chậm giãn cột sống hướng dẫn đúng kỹ thuật"
    assert query("(Bài thử)") == "(Bài thử) hướng dẫn đúng kỹ thuật"
    # Dấu tiếng Việt được mã hoá (UTF-8 %xx), "&" và "/" không làm vỡ tham số
    raw = exercise_video_url(_fallback_exercise("Cat-Cow & Thở chậm giãn cột sống"))
    assert raw.isascii() and "%E1%BB%9F" in raw and "%26" in raw and "&" not in raw.split("?", 1)[1]


def test_injury_region_detection_and_broken_arm_plan_filtering():
    from models.profile import UserProfile
    from services.training.personalization import build_daily_workout_plan, detect_injury_regions

    assert detect_injury_regions("Hôm nay tôi bị gãy tay trái") == ("upper_limb",)
    assert detect_injury_regions("tay bị đau không chống được") == ("upper_limb",)
    assert detect_injury_regions("bị gãy chân bó bột") == ("lower_limb",)
    assert detect_injury_regions("thoát vị đĩa đệm cột sống") == ("lower_back",)

    profile = UserProfile(
        user_id=uuid.uuid4(),
        age=26,
        gender="male",
        height_cm=172.0,
        weight_kg=68.0,
        activity_level="moderate",
        fitness_goal="maintenance",
        medical_conditions=["other"],
        medical_notes="Bị gãy tay",
        available_equipment=["bodyweight", "dumbbells", "mat"],
    )
    plan = build_daily_workout_plan(profile, focus="auto")
    rec_ids = {ex["id"] for ex in plan["recommended_exercises"]}
    assert rec_ids
    assert rec_ids.isdisjoint({"wall_pushup", "pushup", "plank", "bird_dog", "dead_bug", "cat_cow", "db_curl"})
    assert rec_ids.issubset({"chair_squat", "bw_squat", "glute_bridge", "calf_raise", "march_in_place"})
    assert plan["recommended_intensity"] == "light"
    assert any("tay/vai" in msg for msg in plan["safety_restrictions"])

    upper_plan = build_daily_workout_plan(profile, focus="upper")
    assert upper_plan["recommended_exercises"] == []
    assert "chấn thương" in upper_plan["rationale"].lower()


@pytest.mark.asyncio
async def test_personalize_training_filters_broken_arm_from_feedback(db_session):
    from models.profile import UserProfile
    from services.training.personalization import personalize_training_for_user

    user = User(email=f"arm_{uuid.uuid4().hex[:8]}@test.dev", hashed_password="x", is_active=True)
    db_session.add(user)
    await db_session.flush()
    db_session.add(
        UserProfile(
            user_id=user.id,
            age=25,
            gender="male",
            height_cm=175.0,
            weight_kg=70.0,
            activity_level="moderate",
            fitness_goal="maintenance",
            medical_conditions=[],
            available_equipment=["bodyweight", "dumbbells", "mat"],
        )
    )
    await db_session.flush()

    res = await personalize_training_for_user(
        db_session,
        user.id,
        feedback_text="Hôm nay tôi bị gãy tay, đổi bài tập không dùng tay giúp tôi",
    )
    compat_ids = {ex["id"] for ex in res["compatible_exercises"]}
    assert compat_ids
    assert compat_ids.isdisjoint({"wall_pushup", "pushup", "plank", "db_curl", "db_floor_press", "cat_cow"})
    assert any("tay/vai" in msg for msg in res["safety_restrictions"])


def test_all_curated_exercises_and_daily_plan_include_verified_sources():
    from services.training.personalization import CURATED_EXERCISES, _exercise_out, build_daily_workout_plan

    assert len(CURATED_EXERCISES) == 34
    for ex in CURATED_EXERCISES:
        out = _exercise_out(ex)
        assert out["sources"], f"Missing sources for {ex.id}"
        assert any("acefitness.org/resources/everyone/exercise-library/" in s["url"] for s in out["sources"]), ex.id
        for src in out["sources"]:
            assert src["label"] and src["url"].startswith("https://")

    plan = build_daily_workout_plan(None, focus="auto")
    assert len(plan["sources"]) >= 5
    assert any(s["label"] == "ACE Exercise Library" for s in plan["sources"])
    assert all(s["label"] and s["url"].startswith("https://") for s in plan["sources"])
    assert "ACE Exercise Library" in plan["source_note"] and "ACSM" in plan["source_note"]
