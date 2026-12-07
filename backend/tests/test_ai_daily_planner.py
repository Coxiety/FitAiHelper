"""Tests cho AI Daily Workout Planner: đọc chỉ số + bữa ăn + lịch tập 3 ngày, hậu kiểm an toàn và cache."""
from __future__ import annotations

import logging
import uuid
from types import SimpleNamespace

import pytest

from models.meal_log import MealLog, MealType
from models.profile import UserProfile
from models.training_progress import WorkoutCategory, WorkoutIntensity, WorkoutLog
from models.user import User
from services.meals import today_vn
from services.training import ai_planner, personalization


@pytest.mark.asyncio
async def test_ai_planner_uses_metrics_meals_workouts_and_enforces_safety(db_session, monkeypatch):
    ai_planner.clear_ai_planner_cache()

    user = User(email=f"aiplan_{uuid.uuid4().hex[:8]}@test.dev", hashed_password="x", is_active=True)
    db_session.add(user)
    await db_session.flush()

    profile = UserProfile(
        user_id=user.id,
        age=48,
        gender="male",
        height_cm=170.0,
        weight_kg=78.0,
        activity_level="moderate",
        fitness_goal="weight_loss",
        medical_conditions=["musculoskeletal"],
        available_equipment=["bodyweight", "mat"],
    )
    db_session.add(profile)
    db_session.add(
        MealLog(
            user_id=user.id,
            eaten_on=today_vn(),
            meal_type=MealType.SANG,
            grams=300.0,
            label_name="Phở bò (tự nhập)",
            label_unit="g",
            label_energy_kcal_100=120.0,
            energy_kcal=360.0,
            protein_g=22.0,
            fat_g=10.0,
            carb_g=45.0,
        )
    )
    db_session.add(
        WorkoutLog(
            user_id=user.id,
            trained_on=today_vn(),
            activity_name="Tập thân trên",
            category=WorkoutCategory.STRENGTH,
            duration_min=25,
            intensity=WorkoutIntensity.MODERATE,
            muscle_groups=["chest", "triceps"],
        )
    )
    await db_session.flush()

    captured_prompts: list[str] = []
    calls = 0

    class _FakeLLM:
        async def ainvoke(self, messages):
            nonlocal calls
            calls += 1
            captured_prompts.append(str(messages[-1].content))
            # Cố tình chèn 1 bài bị cấm ('jump_squat'), 1 bài bịa ('invented_ex'), set=9 quá ngưỡng, và 3 bài hợp lệ
            return SimpleNamespace(
                content=(
                    '{"intensity": "light", "exercises": ['
                    '{"id": "jump_squat", "sets": 4},'
                    '{"id": "invented_ex", "sets": 3},'
                    '{"id": "glute_bridge", "sets": 9},'
                    '{"id": "wall_pushup", "sets": 2},'
                    '{"id": "bird_dog", "sets": 3}'
                    '], "rationale": "Hôm nay bạn mới nạp 360 kcal từ Phở bò và đã tập thân trên, ưu tiên bài nhẹ giữ khớp."}'
                )
            )

    monkeypatch.setattr(ai_planner, "has_llm_credentials", lambda: True)
    monkeypatch.setattr(ai_planner, "build_chat_llm", lambda **_: _FakeLLM())

    try:
        plan1 = await personalization.build_daily_plan_for_user(db_session, user.id, focus="auto")
        assert calls == 1
        assert plan1["ai_generated"] is True
        assert plan1["nutrition_context"]["eaten_kcal"] == 360.0
        assert "Phở bò (tự nhập)" in plan1["nutrition_context"]["foods_preview"]
        # Prompt gửi cho LLM phải chứa đủ dữ liệu thực tế
        assert "Phở bò (tự nhập)" in captured_prompts[0]
        assert "Tập thân trên" in captured_prompts[0]
        # Bài cấm ('jump_squat') và bài bịa ('invented_ex') không được có trong safe_pool hoặc kết quả
        ids1 = [ex["id"] for ex in plan1["recommended_exercises"]]
        assert "jump_squat" not in ids1
        assert "invented_ex" not in ids1
        assert ids1 == ["glute_bridge", "wall_pushup", "bird_dog"]
        # Số set phải bị kẹp theo ngưỡng an toàn <= 3 cho người có bệnh khớp
        assert all(2 <= ex["default_sets"] <= 3 for ex in plan1["recommended_exercises"])
        assert "360 kcal" in plan1["rationale"]

        # Lần 2 gọi lại không đổi bữa ăn/buổi tập -> hit cache, không gọi LLM
        plan2 = await personalization.build_daily_plan_for_user(db_session, user.id, focus="auto")
        assert calls == 1
        assert plan2["ai_generated"] is True

        # Khi ăn thêm bữa mới -> signature đổi, AI phân tích lại
        db_session.add(
            MealLog(
                user_id=user.id,
                eaten_on=today_vn(),
                meal_type=MealType.TRUA,
                grams=300.0,
                label_name="Cơm gà",
                label_unit="g",
                label_energy_kcal_100=180.0,
                energy_kcal=540.0,
                protein_g=35.0,
                fat_g=16.0,
                carb_g=60.0,
            )
        )
        await db_session.flush()
        plan3 = await personalization.build_daily_plan_for_user(db_session, user.id, focus="auto")
        assert calls == 2
        assert plan3["nutrition_context"]["eaten_kcal"] == 900.0
    finally:
        ai_planner.clear_ai_planner_cache()


@pytest.mark.asyncio
async def test_ai_planner_sanitizes_forbidden_claims_and_falls_back_safely(db_session, monkeypatch, caplog):
    ai_planner.clear_ai_planner_cache()

    user = User(email=f"aifallback_{uuid.uuid4().hex[:8]}@test.dev", hashed_password="x", is_active=True)
    db_session.add(user)
    await db_session.flush()
    db_session.add(
        UserProfile(
            user_id=user.id,
            age=25,
            gender="female",
            height_cm=162.0,
            weight_kg=55.0,
            activity_level="moderate",
            fitness_goal="maintenance",
            medical_conditions=[],
            available_equipment=["bodyweight"],
        )
    )
    await db_session.flush()

    class _FailingLLM:
        async def ainvoke(self, _messages):
            raise RuntimeError("sensitive error detail: Phở bò")

    monkeypatch.setattr(ai_planner, "has_llm_credentials", lambda: True)
    monkeypatch.setattr(ai_planner, "build_chat_llm", lambda **_: _FailingLLM())

    try:
        with caplog.at_level(logging.WARNING):
            plan_err = await personalization.build_daily_plan_for_user(db_session, user.id, focus="auto")
        assert plan_err["ai_generated"] is False
        assert len(plan_err["recommended_exercises"]) >= 3
        assert "Phở bò" not in caplog.text

        # Kiểm tra chặn câu hứa giảm cân / số kcal đốt
        sanitized = ai_planner._sanitize_rationale("Chắc chắn giảm 3 kg và đốt cháy 500 kcal!", "Kế hoạch an toàn.")
        assert sanitized == "Kế hoạch an toàn."
    finally:
        ai_planner.clear_ai_planner_cache()
