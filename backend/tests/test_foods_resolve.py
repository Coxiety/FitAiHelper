"""Tests services/foods/resolve.py: chọn đúng MỘT món hoặc trả lựa chọn, không đoán (lát G1).

Phần lớn là test thuần với hàm tìm giả (không DB, không gọi mô hình). Hai test cuối dùng PostgreSQL thật trong
transaction tự rollback (fixture db_session) để kiểm với bảng foods thật.
"""
from types import SimpleNamespace

import pytest

from services.foods.aliases import CookedDish
from services.foods.lookup import (
    MATCH_ALL_WORDS,
    MATCH_EXACT,
    AmbiguousFoodQuery,
    FoodMatch,
    RawOnlyFoodQuery,
    ResolvedMeaning,
)
from services.foods.preparation import FoodPreparation
from services.foods import resolve as rs


def food(id_: int, prep: str = "unknown", name: str = "Món thử"):
    return SimpleNamespace(id=id_, name_vi=f"{name} {id_}", preparation=FoodPreparation(prep))


def fake_search(result=None, exc: Exception | None = None):
    calls = []

    async def search(db, query, limit=5):
        calls.append((query, limit))
        if exc is not None:
            raise exc
        return result or []

    search.calls = calls
    return search


async def resolve(query, search, **kw):
    return await rs.resolve_food(None, query, search=search, **kw)


# ── MATCH ────────────────────────────────────────────────────────────────────
async def test_single_exact_match_is_chosen():
    f = food(1, "cooked")
    out = await resolve("bánh phở", fake_search([FoodMatch(food=f, level=MATCH_EXACT),
                                                  FoodMatch(food=food(2), level=MATCH_ALL_WORDS)]))
    assert (out.status, out.food, out.choices) == (rs.MATCH, f, [])


async def test_said_cooked_and_match_is_cooked_is_chosen():
    f = food(1, "cooked")
    out = await resolve("gà luộc", fake_search([FoodMatch(food=f, level=MATCH_EXACT)]))
    assert out.status == rs.MATCH and out.food is f


async def test_search_gets_query_and_limit():
    search = fake_search([FoodMatch(food=food(1), level=MATCH_EXACT)])
    await resolve("phở", search, limit=4)
    assert search.calls == [("phở", 4)]


# ── CHOOSE ───────────────────────────────────────────────────────────────────
async def test_two_exact_matches_ask_to_choose_between_them_only():
    a, b, c = food(1), food(2), food(3)
    out = await resolve("x", fake_search([FoodMatch(food=a, level=MATCH_EXACT), FoodMatch(food=b, level=MATCH_EXACT),
                                          FoodMatch(food=c, level=MATCH_ALL_WORDS)]))
    assert (out.status, out.reason, out.food) == (rs.CHOOSE, rs.REASON_MULTIPLE, None)
    assert out.choices == [a, b]


async def test_no_exact_match_asks_to_choose():
    a, b = food(1), food(2)
    out = await resolve("x", fake_search([FoodMatch(food=a, level=MATCH_ALL_WORDS),
                                          FoodMatch(food=b, level=MATCH_ALL_WORDS)]))
    assert (out.status, out.reason, out.choices) == (rs.CHOOSE, rs.REASON_MULTIPLE, [a, b])


async def test_only_suggestions_asks_to_choose_with_reason():
    a = food(1)
    out = await resolve("x", fake_search([FoodMatch(food=a, level=MATCH_EXACT, is_suggestion=True)]))
    assert (out.status, out.reason, out.choices) == (rs.CHOOSE, rs.REASON_SUGGESTIONS_ONLY, [a])


async def test_ambiguous_term_flattens_meanings_without_duplicates():
    a, b, c = food(1), food(2), food(3)
    exc = AmbiguousFoodQuery("bơ", [ResolvedMeaning("quả bơ", [a, b]), ResolvedMeaning("bơ động vật", [b, c])])
    out = await resolve("bơ", fake_search(exc=exc))
    assert (out.status, out.reason, out.term) == (rs.CHOOSE, rs.REASON_AMBIGUOUS, "bơ")
    assert out.choices == [a, b, c] and out.food is None


async def test_choices_are_capped():
    foods = [food(i) for i in range(10)]
    exc = AmbiguousFoodQuery("x", [ResolvedMeaning("nghĩa", foods)])
    out = await resolve("x", fake_search(exc=exc), limit=3)
    assert [f.id for f in out.choices] == [0, 1, 2]


# ── RAW_ONLY / NOT_FOUND ─────────────────────────────────────────────────────
async def test_raw_table_only_returns_raw_items_not_a_match():
    rice = food(1, "raw")
    exc = RawOnlyFoodQuery(CookedDish(label="xôi", raw_label="gạo nếp", refs=()), [rice])
    out = await resolve("xôi", fake_search(exc=exc))
    assert (out.status, out.reason, out.dish, out.food) == (rs.RAW_ONLY, rs.REASON_RAW_TABLE, "xôi", None)
    assert out.choices == [rice]


@pytest.mark.parametrize("prep", ["raw", "unknown", "processed", "dried"])
async def test_said_cooked_but_match_not_cooked_is_raw_only(prep):
    f = food(1, prep)
    out = await resolve("thịt bò nướng", fake_search([FoodMatch(food=f, level=MATCH_EXACT)]))
    assert (out.status, out.reason, out.dish, out.food) == (rs.RAW_ONLY, rs.REASON_SAID_COOKED, "thịt bò nướng", None)
    assert out.choices == [f]


async def test_no_match_is_not_found():
    out = await resolve("zzz", fake_search([]))
    assert (out.status, out.food, out.choices) == (rs.NOT_FOUND, None, [])


# ── Hàm phụ ──────────────────────────────────────────────────────────────────
def test_food_preparation_accepts_enum_string_and_none():
    assert rs.food_preparation(SimpleNamespace(preparation=FoodPreparation.RAW)) is FoodPreparation.RAW
    assert rs.food_preparation(SimpleNamespace(preparation="cooked")) is FoodPreparation.COOKED
    assert rs.food_preparation(SimpleNamespace(preparation=None)) is FoodPreparation.UNKNOWN


def test_says_cooked():
    assert rs.says_cooked("gà luộc") and rs.says_cooked("thịt bò nướng")
    assert not rs.says_cooked("thịt bò")


# ── Với bảng foods thật ──────────────────────────────────────────────────────
async def test_real_table_ambiguous_and_ref_lookup(db_session):
    out = await rs.resolve_food(db_session, "bơ")
    assert out.status == rs.CHOOSE and out.reason == rs.REASON_AMBIGUOUS and out.choices
    f = await rs.food_by_source_ref(db_session, "USDA_SR_LEGACY_2018", "171477")
    assert f is not None and f.name_vi.startswith("Ức gà nướng chín")
    assert await rs.food_by_source_ref(db_session, "VN2007", "999999999") is None


async def test_real_table_cooked_dish_with_raw_only_data(db_session):
    out = await rs.resolve_food(db_session, "cháo")
    assert out.status == rs.RAW_ONLY and out.reason == rs.REASON_RAW_TABLE and out.choices
    assert all(rs.food_preparation(f) is FoodPreparation.RAW for f in out.choices)
