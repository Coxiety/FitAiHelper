"""G8: 60 mục USDA SR Legacy đã nấu và từ khoá đi kèm (bảng duyệt usda_de_xuat_bo_sung.csv).

- Nạp đủ 60 mục, trừ 168914 (VN 2007 đã có bún, bánh phở dạng ăn được) và 171982 (mực chiên, chưa rõ tẩm bột).
- Không gán món kho vào mục om/nấu chín; loài chỉ gần đúng có nhãn trong tên.
- Phần DB nạp dữ liệu trong transaction tự rollback (fixture foods_session). Không gọi Gemini.
"""
import re

import pytest
from sqlalchemy import select

from models.food import Food
from services.foods.aliases import (
    _COOKED_KEYWORDS,
    COOKED_DISHES,
    FOOD_ALIASES,
    NOT_MAPPED_KHO,
    find_cooked_dish,
)
from services.foods.lookup import search_foods, split_serving
from services.foods.normalize import normalize_search
from services.foods.resolve import MATCH, resolve_food
from services.foods.sources import USDA_SR
from services.foods.usda import APPROX_MARK, USDA_SELECTION, load_usda_foods, read_subset_csv
from tests.test_foods_db import FIXTURE_FOODS, foods_session, seed  # noqa: F401 — fixture dùng chung
from tests.test_foods_usda import SUBSET_FILE

G8_IDS = {fdc for fdc, _ in _COOKED_KEYWORDS}


# ── Cấu hình ─────────────────────────────────────────────────────────────────
def test_selection_has_g8_items_and_excludes_unverified():
    ids = [p.fdc_id for p in USDA_SELECTION]
    assert len(ids) == len(set(ids)) == 80
    assert G8_IDS <= set(ids) and len(G8_IDS) == 60
    assert 168914 not in ids and 171982 not in ids


def test_only_other_species_items_are_marked_approximate():
    marked = {p.fdc_id for p in USDA_SELECTION if APPROX_MARK in p.name_vi}
    assert marked == {175166, 171994, 174205}
    assert all("loài khác" in p.name_vi for p in USDA_SELECTION if p.fdc_id in marked)


def test_kho_dishes_are_not_mapped():
    for key in NOT_MAPPED_KHO:
        assert key not in FOOD_ALIASES, key
    assert not [k for k in FOOD_ALIASES if re.search(r"(^|\s)kho(\s|$)", k)]
    assert FOOD_ALIASES["bò hầm"].refs == FOOD_ALIASES["bò om"].refs == ((USDA_SR, "169494"),)


def test_xoi_points_to_cooked_sticky_rice():
    assert find_cooked_dish("xôi") is None and "xôi" not in COOKED_DISHES
    assert FOOD_ALIASES["xôi"].refs == ((USDA_SR, "169711"),) == FOOD_ALIASES["xoi"].refs
    assert "cháo" in COOKED_DISHES                                   # cháo vẫn chỉ có gạo sống


# ── Tra trên dữ liệu đã nạp (transaction rollback) ───────────────────────────
@pytest.fixture
async def g8_session(foods_session):
    if not SUBSET_FILE.exists():
        pytest.skip("Chưa có data/foods/usda_selected.csv")
    await seed(foods_session, foods=FIXTURE_FOODS)
    await load_usda_foods(foods_session, read_subset_csv(SUBSET_FILE))
    await foods_session.flush()
    return foods_session


@pytest.mark.parametrize("query,fdc", [
    ("sườn nướng", "167827"), ("sườn cơm tấm", "167827"), ("thịt heo nướng", "167851"), ("thịt lợn nướng", "167851"),
    ("trứng chiên", "173423"), ("trứng ốp la", "173423"), ("hột gà ốp la", "173423"), ("xôi", "169711"),
    ("xôi trắng", "169711"), ("gà luộc", "171051"), ("bò hầm", "169494"), ("cá tra chín", "175166"),
    ("đậu phụ chiên", "172451"), ("giá xào", "169138"), ("giấm", "172237"),
])
async def test_keywords_resolve_to_one_cooked_item(g8_session, query, fdc):
    res = await resolve_food(g8_session, query)
    assert res.status == MATCH and (res.food.source.code, res.food.source_ref) == (USDA_SR, fdc), (res.status, res.choices)


@pytest.mark.parametrize("query", ["thịt kho", "bò kho", "cá kho"])
async def test_kho_is_not_matched_to_braised_or_dried(g8_session, query):
    res = await resolve_food(g8_session, query)
    assert res.status != MATCH
    refs = {m.food.source_ref for m in await search_foods(g8_session, query, limit=10) if not m.is_suggestion}
    assert "169494" not in refs and "168297" not in refs


async def test_all_g8_items_loaded_as_cooked_or_condiment(g8_session):
    rows = (await g8_session.execute(select(Food).where(Food.source_ref.in_([str(i) for i in G8_IDS])))).scalars().all()
    assert len(rows) == 60
    condiments = {"174529", "172886", "172237"}
    for f in rows:
        assert f.preparation.value == ("unknown" if f.source_ref in condiments else "cooked"), f.name_vi


# ── Dữ liệu thật: từ khoá mới không trùng tên một mục khác (sẽ thành hai mục "đúng tên") ──
async def test_new_keywords_do_not_shadow_existing_names(db_session):
    try:
        foods = (await db_session.execute(select(Food))).scalars().all()
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Không đọc được bảng foods ({type(exc).__name__})")
    if not foods:
        pytest.skip("Bảng foods chưa có dữ liệu")
    names = {}
    for f in foods:
        for n in {f.name_search, normalize_search(split_serving(f)[0])}:
            names.setdefault(n, set()).add(f.source_ref)
    keys = {k for _, ks in _COOKED_KEYWORDS for k in ks} | {"vịt luộc"}
    clash = {k: names[normalize_search(k)] for k in keys
             if normalize_search(k) in names and not names[normalize_search(k)] <= {r for _, r in FOOD_ALIASES[k].refs}}
    assert clash == {}
