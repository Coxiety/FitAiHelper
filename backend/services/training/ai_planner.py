"""Lập lịch tập hôm nay bằng AI thực (LLM) dựa trên chỉ số cơ thể, bữa ăn trong ngày & lịch sử tập.

Kiến trúc Closed-Catalog + Safety Guardrail:
1. Thu thập chỉ số sức khoẻ (BMI, mục tiêu, bệnh lý, dụng cụ), bữa ăn đã ghi hôm nay
   (tổng kcal/macro đã nạp so với mục tiêu, tên món) và nhật ký tập 3 ngày gần nhất.
2. Tiền lọc danh mục bài tập an toàn (`filter_safe_exercises`) theo bệnh lý & thiết bị
   để LLM CHỈ được phép chọn bài từ danh sách đã kiểm duyệt (không tự bịa bài).
3. Hậu kiểm chặt đầu ra JSON, kẹp số set an toàn, tính lại thời lượng/nhóm cơ từ catalog,
   cache theo chữ ký (hồ sơ + bữa ăn + lịch tập + focus), và fallback mượt về luật thuần
   nếu thiếu API key hoặc LLM lỗi/timeout. Không ghi thông tin sức khoẻ/món ăn ra log.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import uuid
from collections import OrderedDict
from datetime import timedelta
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from models.profile import UserProfile
from models.training_progress import DailyWorkoutPlan, MUSCLE_GROUP_LABELS, WorkoutLog
from services import meals as meal_service
from services.ai_agents.llm_factory import build_chat_llm, message_text
from services.health_rules import declared_conditions
from services.metrics_service import profile_metrics_summary
from services.training.personalization import (
    BEGINNER,
    ExerciseOption,
    _exercise_out,
    detect_injury_regions,
    exercise_sources_for_id,
    expand_accessible_equipment,
    filter_safe_exercises,
)

logger = logging.getLogger(__name__)

AI_PLANNER_TIMEOUT_SECONDS = 25.0
_CACHE_MAX = 256
_AI_PLAN_CACHE: OrderedDict[tuple[str, ...], dict[str, Any]] = OrderedDict()

_UNSAFE_CLAIM_RE = re.compile(
    r"(?:đốt(?:\s+cháy)?\s*\d+|tiêu\s+hao\s*\d+\s*kcal|chắc\s+chắn\s+giảm|cam\s+kết\s+giảm)",
    flags=re.IGNORECASE,
)
_INTERNAL_CODE_RE = re.compile(r"\b[a-z]+(?:_[a-z0-9]+)+\b")

# Công thức nhiên liệu trước tập theo cân nặng (xem docs/NGUON_SO_LIEU.md mục m):
# - ACSM 2016 (PMID 26891166): tối thiểu 1,0 g carb / kg (khoảng 1–4 g/kg, 1–4 giờ trước tập)
# - ISSN 2017 (PMID 28919842): tối thiểu 0,25 g protein / kg / cữ (khoảng 0,25–0,40 g/kg)
# - Atwater (4 kcal/g carb + 4 kcal/g protein) → tối thiểu 5,0 kcal / kg cân nặng
PREWORKOUT_CARB_G_PER_KG = 1.0
PREWORKOUT_PROTEIN_G_PER_KG = 0.25
PREWORKOUT_KCAL_PER_KG = 5.0

# "3–5 bài" và "3 bài light, số set 2" trong lời nhắc: lựa chọn thiết kế của nhóm, xem docs/NGUON_SO_LIEU.md mục g.
_SYSTEM_PROMPT = (
    "Bạn là trợ lý điều phối buổi tập an toàn của FitAI.\n"
    "Nhiệm vụ: dựa vào CHỈ SỐ CƠ THỂ, THỨC ĂN ĐÃ ĂN HÔM NAY (kcal/đạm/carb/béo & tên món) "
    "và CÁC BUỔI TẬP 3 NGÀY GẦN ĐÂY, hãy chọn 3–5 bài tập phù hợp nhất CHỈ TỪ danh sách `safe_pool` đã cung cấp.\n"
    "Nguyên tắc bắt buộc:\n"
    "1. CHỈ chọn `id` có mặt trong `safe_pool`; tuyệt đối KHÔNG bịa bài mới hoặc đổi sang bài ngoài danh sách.\n"
    "2. Điều chỉnh thực tế theo bữa ăn & thể trạng:\n"
    "   - Nếu `today_nutrition.low_preworkout_fuel` là true (chưa nạp đủ tối thiểu 1,0 g carb/kg và 5,0 kcal/kg theo ACSM 2016 + ISSN 2017) "
    "hoặc có bệnh chuyển hoá/tim mạch: ưu tiên 3 bài cường độ `light`, số set 2, nhắc giữ nhịp vừa phải và ăn nhẹ carb/đạm dễ tiêu trước tập.\n"
    "   - Nếu đã nạp dư calo so với `target_kcal` hoặc nhiều carb/mặn so với mục tiêu: ưu tiên cân bằng toàn thân hoặc cardio ít xung lực (nếu có trong safe_pool), giữ nhịp đều.\n"
    "   - Nếu `today_nutrition.protein_dose_met` là true (đạt tối thiểu 0,25 g đạm/kg theo ISSN 2017) và mục tiêu tăng cơ: ưu tiên bài sức mạnh cho nhóm cơ CHƯA tập dày trong 2 ngày qua.\n"
    "   - Nếu `refresh_requested` là true: đánh giá lại theo bữa ăn/buổi tập mới nhất và ưu tiên đổi 1–2 bài so với `previous_exercise_ids` nếu `safe_pool` đủ đa dạng.\n"
    "3. Trường `rationale` (1–2 câu tiếng Việt tự nhiên, tối đa 220 ký tự) phải nêu rõ căn cứ từ chỉ số/bữa ăn hôm nay; "
    "KHÔNG hứa giảm cân, KHÔNG nêu số kcal đốt, KHÔNG chẩn đoán bệnh, "
    "và TUYỆT ĐỐI KHÔNG nhắc tên biến hay mã kỹ thuật (như low_preworkout_fuel, protein_dose_met, upper_limb, safe_pool).\n"
    "4. Trả về DUY NHẤT một JSON hợp lệ:\n"
    '{"intensity": "light|moderate", "exercises": [{"id": "exercise_id", "sets": 3}], "rationale": "..."}'
)


def evaluate_preworkout_nutrition(
    weight_kg: float | None,
    eaten_kcal: float,
    eaten_carb_g: float,
    eaten_protein_g: float,
) -> dict[str, Any]:
    """Tính ngưỡng nhiên liệu tối thiểu trước buổi tập theo `weight_kg` (ACSM 2016 + ISSN 2017)."""
    if weight_kg is None or weight_kg <= 0:
        return {
            "min_preworkout_kcal": None,
            "min_preworkout_carb_g": None,
            "min_preworkout_protein_g": None,
            "low_preworkout_fuel": False,
            "protein_dose_met": False,
        }
    min_carb_g = round(float(weight_kg) * PREWORKOUT_CARB_G_PER_KG, 1)
    min_protein_g = round(float(weight_kg) * PREWORKOUT_PROTEIN_G_PER_KG, 1)
    min_kcal = round(float(weight_kg) * PREWORKOUT_KCAL_PER_KG, 1)
    return {
        "min_preworkout_kcal": min_kcal,
        "min_preworkout_carb_g": min_carb_g,
        "min_preworkout_protein_g": min_protein_g,
        "low_preworkout_fuel": (eaten_kcal < min_kcal) or (eaten_carb_g < min_carb_g),
        "protein_dose_met": eaten_protein_g >= min_protein_g,
    }

_PERSISTED_PLAN_KEYS = (
    "focus",
    "recommended_level",
    "recommended_exercise_count",
    "recommended_sets_per_exercise",
    "recommended_duration_min",
    "recommended_intensity",
    "rationale",
    "primary_muscles",
    "secondary_muscles",
    "recommended_exercises",
    "ai_generated",
)


def clear_ai_planner_cache() -> None:
    """Xoá cache in-memory của bộ lập lịch tập AI (dùng cho test)."""
    _AI_PLAN_CACHE.clear()


def has_llm_credentials() -> bool:
    """Kiểm tra có API key cho provider LLM đang cấu hình hay không."""
    provider = settings.LLM_PROVIDER.strip().lower()
    if provider == "openrouter":
        return bool((settings.OPENROUTER_API_KEY or "").strip())
    return bool((settings.GOOGLE_API_KEY or "").strip())


def _extract_json_object(raw: str) -> dict[str, Any]:
    text = (raw or "").strip()
    if not text:
        return {}
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    if fence:
        text = fence.group(1).strip()
    else:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end > start:
            text = text[start : end + 1]
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def _filter_pool_by_focus(safe_pool: list[ExerciseOption], focus: str) -> list[ExerciseOption]:
    if focus == "calisthenics":
        return [e for e in safe_pool if e.track == "calisthenics" or e.pattern in ("core", "mobility")]
    if focus == "weights":
        weights = [e for e in safe_pool if e.track == "weights_machines"]
        return weights or list(safe_pool)
    if focus == "upper":
        upper = [e for e in safe_pool if e.pattern in ("push", "pull", "arm", "core")]
        return upper or list(safe_pool)
    if focus == "lower":
        lower = [e for e in safe_pool if e.pattern in ("squat", "hinge", "core")]
        return lower or list(safe_pool)
    return list(safe_pool)


async def _gather_context(
    db: AsyncSession,
    user_id: uuid.UUID,
    profile: UserProfile | None,
    focus: str,
) -> tuple[dict[str, Any], dict[str, Any], str]:
    """Thu thập chỉ số hồ sơ, bữa ăn hôm nay và buổi tập 3 ngày gần đây."""
    today = meal_service.today_vn()
    rows = await meal_service.list_meals(db, user_id, today)
    meals = [m for m, _ in rows]
    food_names = [
        (f.name_vi if f is not None else (m.label_name or m.custom_food_name or ""))
        for m, f in rows
    ]
    food_names = [name.strip() for name in food_names if name and name.strip()]

    metrics = profile_metrics_summary(profile)
    meal_sum = meal_service.summarize(meals, metrics, today)
    eaten = meal_sum.get("eaten") or {}
    target = meal_sum.get("target") or {}

    since_day = today - timedelta(days=3)
    log_rows = (
        await db.execute(
            select(WorkoutLog)
            .where(WorkoutLog.user_id == user_id, WorkoutLog.trained_on >= since_day)
            .order_by(WorkoutLog.trained_on.desc(), WorkoutLog.created_at.desc())
            .limit(8)
        )
    ).scalars().all()

    recent_workouts = [
        {
            "date": lg.trained_on.isoformat(),
            "activity": lg.activity_name,
            "duration_min": lg.duration_min,
            "muscles": [MUSCLE_GROUP_LABELS.get(m, m) for m in (lg.muscle_groups or ())],
        }
        for lg in log_rows
    ]

    eaten_kcal = float(eaten.get("energy_kcal") or 0.0)
    target_kcal = float(target.get("energy_kcal") or 0.0) if target else 0.0
    kcal_pct = round((eaten_kcal / target_kcal) * 100.0, 1) if target_kcal > 0 else None
    eaten_protein_g = round(float(eaten.get("protein_g") or 0.0), 1)
    eaten_carb_g = round(float(eaten.get("carb_g") or 0.0), 1)
    weight_kg = getattr(profile, "weight_kg", None) if profile else None
    fuel_metrics = evaluate_preworkout_nutrition(
        weight_kg,
        round(eaten_kcal, 1),
        eaten_carb_g,
        eaten_protein_g,
    )

    nutrition_ctx = {
        "meals_count": len(meals),
        "eaten_kcal": round(eaten_kcal, 1),
        "target_kcal": round(target_kcal, 1) if target_kcal > 0 else None,
        "kcal_pct": kcal_pct,
        "eaten_protein_g": eaten_protein_g,
        "eaten_carb_g": eaten_carb_g,
        "eaten_fat_g": round(float(eaten.get("fat_g") or 0.0), 1),
        "foods_preview": food_names[:6],
        **fuel_metrics,
    }

    conditions = declared_conditions(profile.medical_conditions if profile else ())
    injury_regions = detect_injury_regions(getattr(profile, "medical_notes", None) if profile else None)
    stored_eq = sorted(set(getattr(profile, "available_equipment", None) or ())) if profile else []

    context_payload = {
        "focus": focus,
        "user_metrics": {
            "age": profile.age if profile else None,
            "gender": profile.gender if profile else None,
            "weight_kg": weight_kg,
            "bmi": metrics.get("bmi"),
            "bmi_asia_category": metrics.get("bmi_asia_category"),
            "fitness_goal": profile.fitness_goal if profile else None,
            "activity_level": profile.activity_level if profile else None,
            "medical_conditions": conditions,
            "injury_regions": list(injury_regions),
            "equipment": stored_eq,
        },
        "today_nutrition": nutrition_ctx,
        "recent_workouts_3d": recent_workouts,
    }

    sig_src = json.dumps(
        {
            "m": context_payload["user_metrics"],
            "n": nutrition_ctx,
            "w": [(lg.trained_on.isoformat(), lg.activity_name, list(lg.muscle_groups or ())) for lg in log_rows],
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    sig_hash = hashlib.sha256(sig_src.encode("utf-8")).hexdigest()[:20]
    return context_payload, nutrition_ctx, sig_hash


def _sanitize_rationale(raw_rationale: str, fallback_rationale: str) -> str:
    clean = " ".join(str(raw_rationale or "").split()).strip()
    if not clean or len(clean) < 12 or _UNSAFE_CLAIM_RE.search(clean) or _INTERNAL_CODE_RE.search(clean):
        return fallback_rationale
    if len(clean) > 260:
        clean = clean[:257].rstrip(" ,.;") + "..."
    return clean


def _apply_validated_selection(
    base_plan: dict[str, Any],
    payload: dict[str, Any],
    safe_by_id: dict[str, ExerciseOption],
    *,
    is_caution: bool,
    nutrition_ctx: dict[str, Any],
) -> dict[str, Any] | None:
    raw_exs = payload.get("exercises")
    if not isinstance(raw_exs, list):
        return None

    # Nguồn 2–4 hiệp: xem docs/NGUON_SO_LIEU.md mục a; mức 2–3 khi thận trọng: mục e.
    min_sets, max_sets = (2, 3) if is_caution else (2, 4)
    chosen: list[tuple[ExerciseOption, int]] = []
    seen_ids: set[str] = set()

    for entry in raw_exs:
        # Tối đa 5 bài (và tối thiểu 3 bên dưới): lựa chọn thiết kế của nhóm, xem docs/NGUON_SO_LIEU.md mục g.
        if len(chosen) >= 5:
            break
        if isinstance(entry, str):
            ex_id, raw_sets = entry.strip(), int(base_plan.get("recommended_sets_per_exercise") or 3)
        elif isinstance(entry, dict):
            ex_id = str(entry.get("id") or "").strip()
            try:
                raw_sets = int(entry.get("sets") or base_plan.get("recommended_sets_per_exercise") or 3)
            except (TypeError, ValueError):
                raw_sets = int(base_plan.get("recommended_sets_per_exercise") or 3)
        else:
            continue

        ex = safe_by_id.get(ex_id)
        if ex is None or ex_id in seen_ids:
            continue
        seen_ids.add(ex_id)
        clamped_sets = max(min_sets, min(max_sets, raw_sets))
        chosen.append((ex, clamped_sets))

    if len(chosen) < 3:
        return None

    rec_items = [_exercise_out(ex, sets_override=sets) for ex, sets in chosen]
    # Lựa chọn thiết kế của nhóm (+4 phút, kẹp 12–90 phút), xem docs/NGUON_SO_LIEU.md mục g.
    est_minutes = max(12, min(90, round(sum(sets * ex.est_min_per_set for ex, sets in chosen) + 4)))

    primary_muscles: list[str] = []
    secondary_muscles: list[str] = []
    for ex, _ in chosen:
        for m in ex.primary_muscles:
            if m not in primary_muscles:
                primary_muscles.append(m)
        for m in ex.secondary_muscles:
            if m not in primary_muscles and m not in secondary_muscles:
                secondary_muscles.append(m)

    raw_intensity = str(payload.get("intensity") or "").strip().lower()
    intensity = raw_intensity if raw_intensity in ("light", "moderate") else base_plan["recommended_intensity"]
    if nutrition_ctx.get("low_preworkout_fuel"):
        intensity = "light"
    elif is_caution and base_plan.get("recommended_level") == BEGINNER and base_plan.get("recommended_intensity") == "light":
        intensity = "light"

    avg_sets = round(sum(s for _, s in chosen) / len(chosen))
    updated = dict(base_plan)
    updated.update({
        "recommended_exercise_count": len(rec_items),
        "recommended_sets_per_exercise": avg_sets,
        "recommended_duration_min": est_minutes,
        "recommended_intensity": intensity,
        "rationale": _sanitize_rationale(str(payload.get("rationale") or ""), str(base_plan.get("rationale") or "")),
        "primary_muscles": primary_muscles,
        "secondary_muscles": secondary_muscles,
        "recommended_exercises": rec_items,
        "ai_generated": True,
        "nutrition_context": nutrition_ctx,
    })
    return updated


def _extract_persisted_payload(plan: dict[str, Any]) -> dict[str, Any]:
    return {key: plan[key] for key in _PERSISTED_PLAN_KEYS if key in plan}


def _restore_persisted_plan(
    base_plan: dict[str, Any],
    saved_payload: dict[str, Any],
    nutrition_ctx: dict[str, Any],
) -> dict[str, Any] | None:
    rec_exs = saved_payload.get("recommended_exercises")
    if not isinstance(rec_exs, list) or not rec_exs:
        return None
    restored = dict(base_plan)
    for key in _PERSISTED_PLAN_KEYS:
        if key in saved_payload:
            restored[key] = saved_payload[key]
    restored["recommended_exercises"] = [
        (
            {**ex, "sources": exercise_sources_for_id(str(ex.get("id") or ""))}
            if isinstance(ex, dict) and not ex.get("sources")
            else ex
        )
        for ex in restored.get("recommended_exercises") or ()
    ]
    restored["rationale"] = _sanitize_rationale(
        str(restored.get("rationale") or ""),
        str(base_plan.get("rationale") or ""),
    )
    restored["nutrition_context"] = nutrition_ctx
    return restored


async def enhance_daily_plan_with_ai(
    db: AsyncSession,
    user_id: uuid.UUID,
    profile: UserProfile | None,
    base_plan: dict[str, Any],
    *,
    focus: str = "auto",
    extra_equipment: list[str] | tuple[str, ...] = (),
    refresh: bool = False,
) -> dict[str, Any]:
    """Dùng LLM chọn & tinh chỉnh lịch tập hôm nay trên tập bài an toàn dựa trên chỉ số & bữa ăn.

    Kế hoạch hợp lệ được lưu theo (user_id, plan_date, focus) trong PostgreSQL để giữ nguyên
    trong suốt ngày hiện tại khi người dùng rời/quay lại trang; chỉ gọi LLM tạo lại khi
    sang ngày mới hoặc người dùng chủ động truyền `refresh=True`.
    """
    context_payload, nutrition_ctx, _sig_hash = await _gather_context(db, user_id, profile, focus)
    result_fallback = dict(base_plan)
    result_fallback["ai_generated"] = False
    result_fallback["nutrition_context"] = nutrition_ctx
    if nutrition_ctx.get("low_preworkout_fuel") and result_fallback.get("recommended_intensity") == "moderate":
        result_fallback["recommended_intensity"] = "light"

    today = meal_service.today_vn()
    saved_row: DailyWorkoutPlan | None = None
    if not extra_equipment:
        saved_row = await db.scalar(
            select(DailyWorkoutPlan).where(
                DailyWorkoutPlan.user_id == user_id,
                DailyWorkoutPlan.plan_date == today,
                DailyWorkoutPlan.focus == focus,
            )
        )
        if not refresh and saved_row is not None:
            restored = _restore_persisted_plan(base_plan, saved_row.plan_payload or {}, nutrition_ctx)
            if restored is not None:
                return restored

    if not has_llm_credentials():
        return result_fallback

    conditions = declared_conditions(profile.medical_conditions if profile else ())
    injury_regions = detect_injury_regions(getattr(profile, "medical_notes", None) if profile else None)
    stored_eq = list(getattr(profile, "available_equipment", None) or ()) if profile else []
    accessible = expand_accessible_equipment(list(dict.fromkeys([*stored_eq, *extra_equipment])))
    max_level = str(base_plan.get("recommended_level") or BEGINNER)

    safe_pool, _ = filter_safe_exercises(
        accessible_equipment=accessible,
        max_level=max_level,
        conditions=conditions,
        injury_regions=injury_regions,
    )
    pool = _filter_pool_by_focus(safe_pool, focus)
    if len(pool) < 3:
        return result_fallback

    safe_by_id = {e.id: e for e in pool}
    compact_pool = [
        {
            "id": e.id,
            "name": e.name_vi,
            "pattern": e.pattern,
            "track": e.track,
            "level": e.level,
            "primary_muscles": list(e.primary_muscles),
            "impact": e.impact,
        }
        for e in pool
    ]
    prompt_body: dict[str, Any] = {
        **context_payload,
        "safe_pool": compact_pool,
    }
    if refresh and saved_row is not None and isinstance(saved_row.plan_payload, dict):
        prev_ids = [
            str(ex.get("id"))
            for ex in (saved_row.plan_payload.get("recommended_exercises") or [])
            if isinstance(ex, dict) and ex.get("id")
        ]
        if prev_ids:
            prompt_body["refresh_requested"] = True
            prompt_body["previous_exercise_ids"] = prev_ids

    user_prompt = json.dumps(prompt_body, ensure_ascii=False)

    try:
        llm = build_chat_llm(temperature=0.35 if refresh else 0.2, reasoning_effort="none")
        resp = await asyncio.wait_for(
            llm.ainvoke([SystemMessage(content=_SYSTEM_PROMPT), HumanMessage(content=user_prompt)]),
            timeout=AI_PLANNER_TIMEOUT_SECONDS,
        )
        raw_text = message_text(getattr(resp, "content", ""))
        payload = _extract_json_object(raw_text)
    except Exception as exc:  # noqa: BLE001 — fallback mượt về kế hoạch rule-based
        logger.warning("AI daily workout planner fallback (%s)", type(exc).__name__)
        return result_fallback

    is_caution = bool(
        conditions
        or injury_regions
        or nutrition_ctx.get("low_preworkout_fuel")
        or max_level == BEGINNER
    )
    enhanced = _apply_validated_selection(
        base_plan,
        payload,
        safe_by_id,
        is_caution=is_caution,
        nutrition_ctx=nutrition_ctx,
    )
    if enhanced is None:
        return result_fallback

    if not extra_equipment:
        persisted_payload = _extract_persisted_payload(enhanced)
        upsert_stmt = (
            pg_insert(DailyWorkoutPlan)
            .values(
                id=uuid.uuid4(),
                user_id=user_id,
                plan_date=today,
                focus=focus,
                plan_payload=persisted_payload,
            )
            .on_conflict_do_update(
                constraint="uq_daily_workout_plans_user_date_focus",
                set_={
                    "plan_payload": persisted_payload,
                    "updated_at": func.clock_timestamp(),
                },
            )
        )
        await db.execute(upsert_stmt)
        await db.flush()

    return enhanced
