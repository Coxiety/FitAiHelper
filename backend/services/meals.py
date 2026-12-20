"""Nhật ký bữa ăn (FR9, nhập theo gam phần ăn được) và tổng hợp theo ngày.

- Ảnh chụp dinh dưỡng do code tính từ bảng foods theo grams lúc ghi/sửa; NULL (không có
  số liệu) giữ NULL, không bao giờ thành 0. LLM và client không gửi giá trị dinh dưỡng.
- Món từ nhãn dinh dưỡng bao bì (lát H1): food_id NULL; ảnh chụp tính từ số liệu trên 100 g/ml
  theo nhãn lưu trong chính dòng nhật ký (label_*_100), cùng cách làm tròn với món trong bảng.
- Mọi truy vấn lọc theo user_id; bản ghi của user khác coi như không tồn tại.
- Ngày theo giờ Việt Nam: giờ UTC hiện tại + 7 tiếng (Việt Nam không đổi giờ mùa hè),
  không dùng ngày/múi giờ của hệ thống.
- Không ghi nội dung nhật ký (thực phẩm, số gam, số liệu) vào log.
"""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.food import Food
from models.meal_log import LABEL_PER_100, MealLog, MealType
from models.profile import UserProfile
from services.foods.lookup import scale
from services.health_rules import contextual_meal_warnings
from services.meal_safety_ai import contextual_meal_warnings_with_ai
from services.metrics_service import profile_metrics_summary

VN_OFFSET = timedelta(hours=7)
MAX_FUTURE_DAYS = 1
SNAPSHOT_FIELDS = ("energy_kcal", "protein_g", "fat_g", "carb_g", "fiber_g")
# Mục "thiếu số liệu" (tổng chưa đầy đủ) chỉ xét 4 trường này; thiếu riêng xơ KHÔNG làm tổng ngày chưa đầy đủ
# (xơ không có mục tiêu, nhiều nguồn không ghi xơ). Dùng chung cho summarize và progress.daily_meal_totals.
COMPLETENESS_FIELDS = ("energy_kcal", "protein_g", "fat_g", "carb_g")
# Trường tổng ngày → trường mục tiêu của metrics_service (xơ không có mục tiêu)
TARGET_FIELDS = {"energy_kcal": "target_calories", "protein_g": "protein_g", "fat_g": "fat_g", "carb_g": "carb_g"}
CARB_NOTE = ("Carb đã ăn là glucid không gồm xơ theo từng nguồn (Bảng thành phần thực phẩm Việt Nam 2007; "
             "USDA: carbohydrate trừ xơ; món USDA không có số xơ thì carb gồm cả xơ). Xơ hai nguồn khác loại "
             "(celluloza / xơ thực phẩm tổng số) nên tổng xơ khi lẫn hai nguồn chỉ mang tính tham khảo.")
# Món từ nhãn: carb là số in trên nhãn (nhãn kiểu Mỹ gồm xơ, nhiều nhãn khác không) — không trừ xơ
LABEL_CARB_NOTE = "Carb theo nhãn, có thể gồm xơ."
BASIS_PER_100 = "per_100"            # số in trên nhãn là trên 100 g / 100 ml
BASIS_PER_SERVING = "per_serving"    # số in trên nhãn là trên một khẩu phần (cần serving_amount)
# Giới hạn trên 100 g/ml (giống ràng buộc ck_meal_logs_label_values của migration 1b04275102ac)
LABEL_MAX_PER_100 = {"energy_kcal": 1000.0, "protein_g": 100.0, "fat_g": 100.0, "carb_g": 100.0, "fiber_g": 100.0}
LABEL_FIELD_VI = {"energy_kcal": "Năng lượng (kcal)", "protein_g": "Chất đạm", "fat_g": "Chất béo",
                  "carb_g": "Carb", "fiber_g": "Chất xơ"}
SOURCE_CATALOG = "catalog"
SOURCE_LABEL = "label"
_ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


class MealNotFoundError(LookupError):
    """Không có mục nhật ký với id này CỦA user hiện tại."""


class MealFoodNotFoundError(LookupError):
    """food_id không có trong bảng foods."""


class MealDateError(ValueError):
    """Ngày ăn không hợp lệ (ở tương lai quá MAX_FUTURE_DAYS ngày)."""


class LabelValueError(ValueError):
    """Số liệu nhãn không hợp lệ (thiếu khẩu phần để quy đổi, hoặc ngoài khoảng cho phép sau khi quy đổi)."""


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def today_vn() -> date:
    """Hôm nay theo giờ Việt Nam = ngày của (giờ UTC hiện tại + 7 tiếng)."""
    return (utc_now().astimezone(timezone.utc) + VN_OFFSET).date()


def parse_day(value: str | None) -> date:
    """'YYYY-MM-DD' → date; None/rỗng → hôm nay (giờ Việt Nam). Sai định dạng → ValueError."""
    if value is None or not str(value).strip():
        return today_vn()
    value = str(value).strip()
    if not _ISO_DATE.fullmatch(value):
        raise ValueError("Ngày phải có dạng YYYY-MM-DD.")
    return date.fromisoformat(value)


def check_eaten_on(day: date) -> date:
    if day > today_vn() + timedelta(days=MAX_FUTURE_DAYS):
        raise MealDateError(f"Không ghi được cho ngày ở tương lai quá {MAX_FUTURE_DAYS} ngày.")
    return day


def snapshot(food: Food, grams: float) -> dict[str, float | None]:
    return {f: scale(getattr(food, f), grams) for f in SNAPSHOT_FIELDS}


def label_snapshot(meal: MealLog, grams: float) -> dict[str, float | None]:
    """Món từ nhãn: số liệu phần ăn = số trên 100 g/ml theo nhãn × grams / 100 (NULL giữ NULL)."""
    return {f: scale(getattr(meal, LABEL_PER_100[f]), grams) for f in SNAPSHOT_FIELDS}


async def _get_food(db: AsyncSession, food_id: int) -> Food:
    food = await db.get(Food, food_id)
    if food is None:
        raise MealFoodNotFoundError("Thực phẩm không tồn tại.")
    return food


async def _get_own_meal(db: AsyncSession, user_id: uuid.UUID, meal_id: uuid.UUID) -> MealLog:
    res = await db.execute(select(MealLog).where(MealLog.id == meal_id, MealLog.user_id == user_id))
    meal = res.scalar_one_or_none()
    if meal is None:
        raise MealNotFoundError("Không tìm thấy mục nhật ký.")
    return meal


async def create_meal(
    db: AsyncSession,
    user_id: uuid.UUID,
    food_id: int,
    grams: float,
    meal_type: MealType,
    eaten_on: date | None = None,
) -> MealLog:
    food = await _get_food(db, food_id)
    meal = MealLog(
        user_id=user_id,
        food_id=food.id,
        eaten_on=check_eaten_on(eaten_on or today_vn()),
        meal_type=meal_type,
        grams=grams,
        **snapshot(food, grams),
    )
    db.add(meal)
    await db.flush()
    await db.refresh(meal)
    return meal


def label_per_100(values: dict[str, float | None], basis: str, serving_amount: float | None) -> dict[str, float | None]:
    """Số liệu nhãn → trên 100 g/ml. Trên khẩu phần thì nhân 100 / serving_amount. NULL giữ NULL (không thành 0).
    Ngoài khoảng cho phép sau quy đổi → LabelValueError (câu nêu rõ trường, để người dùng sửa lại)."""
    if basis == BASIS_PER_SERVING:
        if not serving_amount or serving_amount <= 0:
            raise LabelValueError("Số liệu theo khẩu phần cần số gam/ml của một khẩu phần để quy đổi ra trên 100.")
        factor = 100.0 / serving_amount
    elif basis == BASIS_PER_100:
        factor = 1.0
    else:
        raise LabelValueError("Cách ghi số liệu không hợp lệ.")
    out: dict[str, float | None] = {}
    for field_name in SNAPSHOT_FIELDS:
        value = values.get(field_name)
        if value is None:
            out[field_name] = None
            continue
        per_100 = round(value * factor, 2)
        if per_100 < 0 or per_100 > LABEL_MAX_PER_100[field_name]:
            raise LabelValueError(
                f"{LABEL_FIELD_VI[field_name]} quy ra trên 100 là {per_100:g}, vượt mức cho phép "
                f"({LABEL_MAX_PER_100[field_name]:g}). Kiểm tra lại số trên nhãn và khẩu phần.")
        out[field_name] = per_100
    if out["energy_kcal"] is None:
        raise LabelValueError("Cần số năng lượng (kcal) trên nhãn.")
    return out


async def create_label_meal(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    name: str,
    unit: str,
    serving_text: str | None,
    per_100: dict[str, float | None],
    grams: float,
    meal_type: MealType,
    eaten_on: date | None = None,
) -> MealLog:
    """Ghi món từ nhãn dinh dưỡng (food_id NULL). per_100 là số liệu trên 100 g/ml (label_per_100). Server tự tính
    số liệu của phần ăn; client không gửi giá trị dinh dưỡng của phần ăn. Không đụng bảng foods."""
    meal = MealLog(
        user_id=user_id,
        food_id=None,
        eaten_on=check_eaten_on(eaten_on or today_vn()),
        meal_type=meal_type,
        grams=grams,
        label_name=name,
        label_serving_text=serving_text,
        label_unit=unit,
        **{LABEL_PER_100[f]: per_100.get(f) for f in SNAPSHOT_FIELDS},
    )
    for field_name, value in label_snapshot(meal, grams).items():
        setattr(meal, field_name, value)
    db.add(meal)
    await db.flush()
    await db.refresh(meal)
    return meal


async def update_meal(
    db: AsyncSession,
    user_id: uuid.UUID,
    meal_id: uuid.UUID,
    grams: float | None = None,
    meal_type: MealType | None = None,
) -> MealLog:
    """Chỉ sửa grams và meal_type. Đổi grams → tính lại ảnh chụp từ bảng foods hiện tại, hoặc (món từ nhãn) từ số
    liệu trên 100 g/ml của nhãn đã lưu trong dòng (không nhân tỷ lệ số cũ, nên không dồn sai số làm tròn)."""
    meal = await _get_own_meal(db, user_id, meal_id)
    if grams is not None:
        values = label_snapshot(meal, grams) if meal.is_label else snapshot(await _get_food(db, meal.food_id), grams)
        meal.grams = grams
        for field_name, value in values.items():
            setattr(meal, field_name, value)
    if meal_type is not None:
        meal.meal_type = meal_type
    await db.flush()
    return meal


async def delete_meal(db: AsyncSession, user_id: uuid.UUID, meal_id: uuid.UUID) -> None:
    meal = await _get_own_meal(db, user_id, meal_id)
    await db.delete(meal)
    await db.flush()


async def list_meals(db: AsyncSession, user_id: uuid.UUID, day: date) -> list[tuple[MealLog, Food | None]]:
    """Mọi mục của ngày; Food = None với món từ nhãn (OUTER JOIN: inner join sẽ làm mất món từ nhãn khỏi danh sách
    và khỏi tổng ngày mà không báo)."""
    stmt = (
        select(MealLog, Food)
        .outerjoin(Food, Food.id == MealLog.food_id)
        .where(MealLog.user_id == user_id, MealLog.eaten_on == day)
        .order_by(MealLog.created_at, MealLog.id)
    )
    return [(m, f) for m, f in (await db.execute(stmt)).all()]


async def get_meal_with_food(
    db: AsyncSession, user_id: uuid.UUID, meal_id: uuid.UUID
) -> tuple[MealLog, Food | None]:
    """(mục, thực phẩm); thực phẩm = None với món từ nhãn."""
    meal = await _get_own_meal(db, user_id, meal_id)
    return meal, (None if meal.is_label else await _get_food(db, meal.food_id))


def summarize(
    meals: list[MealLog],
    metrics: dict,
    day: date,
    *,
    food_names: list[str] | None = None,
    conditions=(),
    dietary_restrictions: str | None = None,
) -> dict:
    """Tổng ngày chỉ cộng các mục CÓ số liệu; mục thiếu số liệu được đếm riêng."""
    eaten: dict[str, float] = {}
    missing_by_nutrient: dict[str, int] = {}
    for field_name in SNAPSHOT_FIELDS:
        values = [getattr(m, field_name) for m in meals]
        eaten[field_name] = round(sum(v for v in values if v is not None), 1)
        missing = sum(v is None for v in values)
        if missing and field_name in COMPLETENESS_FIELDS:   # thiếu xơ không tính là thiếu số liệu
            missing_by_nutrient[field_name] = missing
    incomplete_entries = sum(any(getattr(m, f) is None for f in COMPLETENESS_FIELDS) for m in meals)

    target = {k: metrics[src] for k, src in TARGET_FIELDS.items()} if metrics.get("is_complete") else None
    warnings = list(metrics.get("health_warnings") or [])
    if food_names is not None or dietary_restrictions:
        names_list = list(food_names or [getattr(m, "label_name", None) or getattr(m, "custom_food_name", None) or "" for m in meals])
        warnings = contextual_meal_warnings(
            conditions,
            dietary_restrictions,
            eaten,
            target,
            names_list,
            entries_count=len(meals),
            # Giữ cảnh báo MỌI lĩnh vực như main: HealthNotice lấy tên bệnh từ `codes` của mọi cảnh báo và tự chỉ
            # hiện lời khuyên thuộc NUTRITION_DOMAINS, nên lọc ở đây làm mất tên bệnh chỉ có cảnh báo tập luyện.
            domains=None,
        )

    summary = {
        "date": day.isoformat(),
        "entries_count": len(meals),
        "eaten": eaten,
        "incomplete_totals": incomplete_entries > 0,
        "incomplete_entries": incomplete_entries,
        "missing_by_nutrient": missing_by_nutrient,
        "is_complete": bool(metrics.get("is_complete")),
        "missing_fields": list(metrics.get("missing_fields") or []),
        "target": target,
        "remaining": {k: round(target[k] - eaten[k], 1) for k in TARGET_FIELDS} if target is not None else None,
        "carb_note": CARB_NOTE + (f" Món từ nhãn bao bì: {LABEL_CARB_NOTE.lower()}"
                                  if any(getattr(m, "label_name", None) is not None for m in meals) else ""),
        "health_warnings": warnings,
    }
    return summary


async def daily_summary(db: AsyncSession, user_id: uuid.UUID, day: date) -> dict:
    rows = await list_meals(db, user_id, day)
    meals = [m for m, _ in rows]
    food_names = [
        (f.name_vi if f is not None else (m.label_name or m.custom_food_name or ""))
        for m, f in rows
    ]
    profile = (await db.execute(select(UserProfile).where(UserProfile.user_id == user_id))).scalar_one_or_none()
    conditions = profile.medical_conditions if profile is not None else ()
    dietary = profile.dietary_restrictions if profile is not None else None
    summary = summarize(
        meals,
        profile_metrics_summary(profile),
        day,
        food_names=food_names,
        conditions=conditions,
        dietary_restrictions=dietary,
    )
    summary["health_warnings"] = await contextual_meal_warnings_with_ai(
        conditions,
        dietary,
        summary.get("eaten"),
        summary.get("target"),
        food_names,
        entries_count=len(meals),
        base_warnings=summary.get("health_warnings"),
    )
    return summary
