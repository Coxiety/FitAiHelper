"""Nạp bộ USDA SR Legacy đầy đủ (scripts/ingest_usda_full.py) và quan hệ với bộ 80 món đã chọn.

Dùng thư mục SR Legacy THU NHỎ tự tạo trong tmp_path (cùng tên cột với bản CSV của USDA), nên không cần
tải bộ dữ liệu thật. Mọi thao tác DB nằm trong transaction rollback của `foods_session`.
"""
import csv
from pathlib import Path

import pytest
from sqlalchemy import func, select, text

from models.food import Food
from scripts.ingest_usda_full import (
    REQUIRED_FILES,
    build_full_sr_legacy_rows,
    resolve_sr_dir,
    upsert_full_rows,
)
from services.foods.sources import USDA_SR_ID
from services.foods.usda import NUTRIENT_SPEC, USDA_SELECTION, load_usda_foods, read_subset_csv
from tests.test_foods_db import FIXTURE_FOODS, foods_session, seed  # noqa: F401

SUBSET_FILE = Path("data/foods/usda_selected.csv")
N_USDA = len(USDA_SELECTION)
CURATED = {str(p.fdc_id): p.name_vi for p in USDA_SELECTION}
# Hai món trong danh sách đã chọn (tên Việt đã duyệt; yến mạch có preparation chỉnh tay) + ba món mới
SELECTED_REFS = ("171077", "173904")
NEW_FOODS = {"900001": "Kale, raw", "900002": "Oil, olive, salad or cooking", "900003": "Crustaceans, lobster, raw"}
VN_MD5 = text("SELECT md5(string_agg((id, code, name_vi, energy_kcal, carb_g, preparation)::text, '|' "
              "ORDER BY id)) FROM foods WHERE source_id <> :usda")


def _write(path: Path, header: list[str], rows: list[list]) -> None:
    with open(path, "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)


@pytest.fixture
def sr_dir(tmp_path: Path) -> Path:
    """Thư mục SR Legacy tối thiểu: 5 món, đủ 7 chất trong NUTRIENT_SPEC."""
    nutrients = [[str(1000 + i), name, unit] for i, (name, unit) in enumerate(NUTRIENT_SPEC.values())]
    _write(tmp_path / "nutrient.csv", ["id", "name", "unit_name"], nutrients)
    _write(tmp_path / "food_category.csv", ["id", "code", "description"], [["5", "0500", "Poultry Products"]])
    foods = [[ref, "sr_legacy_food", f"Selected item {ref}", "5"] for ref in SELECTED_REFS]
    foods += [[ref, "sr_legacy_food", desc, "5"] for ref, desc in NEW_FOODS.items()]
    _write(tmp_path / "food.csv", ["fdc_id", "data_type", "description", "food_category_id"], foods)
    values = [100.0, 20.0, 5.0, 3.0, 1.0, 70.0, 2.0]  # kcal, đạm, béo, carb tổng, xơ, nước, tro (theo thứ tự SPEC)
    fn = [[str(len(foods) * 10 + i * 10 + j), f[0], n[0], str(v)]
          for i, f in enumerate(foods) for j, (n, v) in enumerate(zip(nutrients, values))]
    _write(tmp_path / "food_nutrient.csv", ["id", "fdc_id", "nutrient_id", "amount"], fn)
    _write(tmp_path / "food_nutrient_conversion_factor.csv", ["id", "fdc_id"], [])
    _write(tmp_path / "food_calorie_conversion_factor.csv",
           ["food_nutrient_conversion_factor_id", "protein_value", "fat_value", "carbohydrate_value"], [])
    return tmp_path


def subset():
    if not SUBSET_FILE.exists():
        pytest.skip("Chưa có data/foods/usda_selected.csv")
    return read_subset_csv(SUBSET_FILE)


async def usda_count(session) -> int:
    return (await session.execute(
        select(func.count()).select_from(Food).where(Food.source_id == USDA_SR_ID))).scalar_one()


async def by_ref(session, ref: str) -> Food:
    return (await session.execute(
        select(Food).where(Food.source_id == USDA_SR_ID, Food.source_ref == ref))).scalar_one()


async def test_full_ingest_twice_no_duplicates_keeps_selected(foods_session, sr_dir):
    await seed(foods_session, foods=FIXTURE_FOODS)
    await load_usda_foods(foods_session, subset())
    oats_before = await by_ref(foods_session, "173904")
    oats_prep = (oats_before.preparation, oats_before.preparation_source)
    vn_before = (await foods_session.execute(VN_MD5, {"usda": USDA_SR_ID})).scalar_one()

    rows = build_full_sr_legacy_rows(sr_dir)
    first = await upsert_full_rows(foods_session, rows)
    second = await upsert_full_rows(foods_session, rows)
    foods_session.expire_all()

    assert first == (len(NEW_FOODS), len(SELECTED_REFS))
    assert second == (0, len(SELECTED_REFS) + len(NEW_FOODS))
    assert await usda_count(foods_session) == N_USDA + len(NEW_FOODS)
    assert (await foods_session.execute(VN_MD5, {"usda": USDA_SR_ID})).scalar_one() == vn_before
    # Món đã chọn: giữ tên Việt đã duyệt và preparation chỉnh tay; món mới dùng tên gốc tiếng Anh
    for ref in SELECTED_REFS:
        assert (await by_ref(foods_session, ref)).name_vi == CURATED[ref]
    oats = await by_ref(foods_session, "173904")
    assert (oats.preparation, oats.preparation_source) == oats_prep
    assert (await by_ref(foods_session, "900001")).name_vi == "Kale, raw"


async def test_selected_ingest_keeps_full_rows_unless_prune(foods_session, sr_dir):
    await seed(foods_session, foods=FIXTURE_FOODS)
    await load_usda_foods(foods_session, subset())
    await upsert_full_rows(foods_session, build_full_sr_legacy_rows(sr_dir))

    stats = await load_usda_foods(foods_session, subset())          # mặc định: không xoá
    assert (stats.deleted_stale, stats.kept_unlisted) == (0, len(NEW_FOODS))
    assert await usda_count(foods_session) == N_USDA + len(NEW_FOODS)

    pruned = await load_usda_foods(foods_session, subset(), prune=True)
    assert pruned.deleted_stale == len(NEW_FOODS)
    assert await usda_count(foods_session) == N_USDA


def test_resolve_sr_dir_explicit_and_missing(sr_dir, tmp_path_factory):
    assert resolve_sr_dir(sr_dir) == sr_dir
    empty = tmp_path_factory.mktemp("trong")
    with pytest.raises(FileNotFoundError, match="food.csv"):
        resolve_sr_dir(empty)
    (sr_dir / REQUIRED_FILES[1]).unlink()
    with pytest.raises(FileNotFoundError, match=REQUIRED_FILES[1]):
        resolve_sr_dir(sr_dir)
