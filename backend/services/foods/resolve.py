"""Chọn ĐÚNG MỘT dòng thực phẩm cho một tên món, hoặc trả các lựa chọn để người dùng chọn — KHÔNG đoán.

Dùng chung cho agent ghi bữa ăn (services/agent_actions.log_meal) và quét ảnh món ăn (POST /meals/analyze-photo).
Tách từ agent_actions.resolve_food (lát G1), giữ nguyên quy tắc:
- Chắc chắn = đúng MỘT mục khớp đúng tên / từ khoá đã duyệt (FoodMatch.is_exact) → MATCH.
- Từ nhiều nghĩa (AmbiguousFoodQuery), nhiều mục khớp đúng tên, không có mục đúng tên, chỉ có gợi ý → CHOOSE kèm
  các lựa chọn (Food, không số liệu ở tầng này).
- Món đã nấu mà bảng chỉ có nguyên liệu sống (RawOnlyFoodQuery), hoặc tên nói rõ đã nấu ("luộc", "nướng"...) mà mục
  tìm được không phải dạng nấu chín → RAW_ONLY kèm các mục sống để người dùng tự quyết.
- Không có mục nào → NOT_FOUND.
KHÔNG dùng resolve_best_food của Coxiety/FitAiHelper (tự chọn nghĩa đầu tiên / tự lấy số nguyên liệu sống).

Hàm tìm được truyền vào (`search`) để nơi gọi tự quyết (agent_actions truyền search_foods của chính nó). Không ghi tên
món vào log; lỗi tra cứu (FoodQueryError, FoodLookupError) để nơi gọi xử lý.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Awaitable, Callable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.food import Food
from models.food_source import FoodSource
from services.foods.lookup import AmbiguousFoodQuery, FoodMatch, RawOnlyFoodQuery, search_foods
from services.foods.preparation import FoodPreparation, classify

MATCH = "match"
CHOOSE = "choose"
RAW_ONLY = "raw_only"
NOT_FOUND = "not_found"

# Lý do của CHOOSE / RAW_ONLY (nơi gọi tự đổi sang câu chữ của mình)
REASON_AMBIGUOUS = "ambiguous"               # từ có nhiều nghĩa (term)
REASON_SUGGESTIONS_ONLY = "suggestions_only"  # không có mục chứa đủ từ, chỉ có mục gần giống
REASON_MULTIPLE = "multiple"                 # nhiều mục khớp hoặc không có mục trùng đúng tên
REASON_RAW_TABLE = "raw_table"               # bảng chỉ có nguyên liệu sống của món đã nấu (dish)
REASON_SAID_COOKED = "said_cooked"           # tên nói đã nấu mà mục tìm được không phải dạng nấu chín

MAX_CHOICES = 6

SearchFn = Callable[..., Awaitable[list[FoodMatch]]]


@dataclass
class Resolution:
    status: str
    food: Food | None = None                       # chỉ có khi status == MATCH
    choices: list[Food] = field(default_factory=list)
    reason: str | None = None
    term: str | None = None                        # từ nhiều nghĩa (REASON_AMBIGUOUS)
    dish: str | None = None                        # món đã nấu (RAW_ONLY)
    raw_label: str | None = None                   # nguyên liệu sống có trong bảng (REASON_RAW_TABLE)


def food_preparation(food: Food) -> FoodPreparation:
    p = getattr(food, "preparation", None)
    return p if isinstance(p, FoodPreparation) else FoodPreparation(p or "unknown")


def says_cooked(query: str) -> bool:
    """Tên nói rõ món đã nấu ("luộc", "nướng", "nấu chín"...), dùng cùng bộ từ khoá với preparation.py."""
    return classify(query, None).value is FoodPreparation.COOKED


def unique_foods(foods: list[Food], limit: int = MAX_CHOICES) -> list[Food]:
    """Bỏ mục trùng id, giữ thứ tự, tối đa `limit` mục."""
    seen: set[int] = set()
    out: list[Food] = []
    for f in foods:
        if f.id not in seen:
            seen.add(f.id)
            out.append(f)
    return out[:limit]


def choose(matches: list[FoodMatch]) -> tuple[Food | None, list[Food]]:
    """(mục chắc chắn, các lựa chọn). Chắc chắn = đúng MỘT mục khớp đúng tên / từ khoá đã duyệt."""
    exact = [m.food for m in matches if m.is_exact]
    if len(exact) == 1:
        return exact[0], []
    if exact:
        return None, exact
    return None, [m.food for m in matches]


async def food_by_source_ref(db: AsyncSession, source_code: str, source_ref: str) -> Food | None:
    """Đúng một dòng theo (mã nguồn, source_ref) — dùng khi người dùng đã chọn một lựa chọn."""
    stmt = (select(Food).join(FoodSource, FoodSource.id == Food.source_id)
            .where(FoodSource.code == source_code, Food.source_ref == source_ref))
    async with db.begin_nested():
        return (await db.execute(stmt)).scalar_one_or_none()


async def resolve_food(db: AsyncSession, food_query: str, *, search: SearchFn = search_foods,
                       limit: int = MAX_CHOICES) -> Resolution:
    """Tra `food_query` và quyết định MATCH / CHOOSE / RAW_ONLY / NOT_FOUND (xem docstring đầu file)."""
    try:
        matches = await search(db, food_query, limit=limit)
    except AmbiguousFoodQuery as amb:
        foods = [f for m in amb.meanings for f in m.foods]
        return Resolution(CHOOSE, choices=unique_foods(foods, limit), reason=REASON_AMBIGUOUS, term=amb.term)
    except RawOnlyFoodQuery as raw:
        return Resolution(RAW_ONLY, choices=unique_foods(raw.foods, limit), reason=REASON_RAW_TABLE,
                          dish=raw.dish.label, raw_label=raw.dish.raw_label)
    if not matches:
        return Resolution(NOT_FOUND)
    food, choices = choose(matches)
    if food is None:
        reason = REASON_SUGGESTIONS_ONLY if all(m.is_suggestion for m in matches) else REASON_MULTIPLE
        return Resolution(CHOOSE, choices=unique_foods(choices, limit), reason=reason)
    if says_cooked(food_query) and food_preparation(food) is not FoodPreparation.COOKED:
        return Resolution(RAW_ONLY, choices=[food], reason=REASON_SAID_COOKED, dish=food_query)
    return Resolution(MATCH, food=food)
