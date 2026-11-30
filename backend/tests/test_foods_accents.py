"""G7: so dấu khi tìm thực phẩm ("kho" ≠ "khô", "bì" ≠ "bí") và từ khoá mới chỉ trỏ tới mục có sẵn.

Truy vấn có dấu: mỗi từ gõ phải khớp đúng dấu; mục sai dấu bị loại khỏi kết quả khớp, xếp cuối trong gợi ý.
Truy vấn không dấu hoàn toàn vẫn so bỏ dấu như cũ.
"""
import pytest
from sqlalchemy import select

from models.food import Food
from services.foods.lookup import accent_mismatch, accent_words, search_foods
from services.foods.resolve import CHOOSE, MATCH, REASON_SUGGESTIONS_ONLY, resolve_food
from tests.test_foods_db import foods_session, make_food, seed  # noqa: F401 — fixture dùng chung

ACCENT_FOODS = [
    make_food(7075, "Thịt bò khô", 345),
    make_food(7076, "Thịt trâu khô", 346),
    make_food(7017, "Thịt lợn nạc", 321),
    make_food(7003, "Thịt bò loại I", 307),
    make_food(7007, "Thịt bồ câu ra ràng", 311),
    make_food(2008, "Khoai lang", 51),
    make_food(7031, "Bì lợn", 335),
    make_food(5019, "Hồng bì", 249),
    make_food(4003, "Bí ngô", 105),
    make_food(4002, "Bí đao (bí xanh)", 104),
    make_food(7069, "Giò lụa", 373),
    make_food(5010, "Dưa bở", 240),
    make_food(1004, "Gạo tẻ máy", 17),
]


def q(text: str) -> list[str]:
    return accent_words(text)


# ── Quy tắc so dấu (không cần DB) ────────────────────────────────────────────
@pytest.mark.parametrize("name,query,expected", [
    ("Thịt bò khô", "thịt kho", True),       # lỗi gốc: kho ≠ khô
    ("Thịt bò khô", "thit kho", False),      # không dấu hoàn toàn: vẫn so bỏ dấu
    ("Khoai lang", "thịt kho", False),       # "kho" khớp đầu "khoai", đúng dấu
    ("Bí ngô", "bì", True),
    ("Bí đao (bí xanh)", "bì", True),
    ("Bì lợn", "bì", False),
    ("Hồng bì", "bì", False),
    ("Bì lợn", "bí", True),
    ("Dưa bở", "bò", True),
    ("Thịt bồ câu ra ràng", "thịt bò", True),
    ("Thịt bò loại I", "thịt bò", False),
    ("Gạo tẻ máy", "gạo te may", True),       # gõ dấu nửa chừng: chỉ còn ra gợi ý (đánh đổi đã ghi)
    ("Gạo tẻ máy", "gao te may", False),
    ("Thịt lợn nạc", "thịt l", False),        # gõ dở: khớp đầu từ
])
def test_accent_mismatch(name, query, expected):
    assert accent_mismatch(name, q(query)) is expected


# ── Tìm trên dữ liệu mẫu ─────────────────────────────────────────────────────
async def test_thit_kho_does_not_match_dried_meat(foods_session):
    await seed(foods_session, foods=ACCENT_FOODS)
    matches = await search_foods(foods_session, "thịt kho", limit=10)
    assert matches and all(m.is_suggestion for m in matches)          # không còn mục "khớp"
    names = [m.food.name_vi for m in matches]
    dried = [i for i, n in enumerate(names) if n.endswith("khô")]
    others = [i for i, n in enumerate(names) if not n.endswith("khô")]
    assert others and (not dried or min(dried) > max(others))          # thịt khô xếp cuối gợi ý
    res = await resolve_food(foods_session, "thịt kho")
    assert res.status == CHOOSE and res.reason == REASON_SUGGESTIONS_ONLY
    assert not res.choices[0].name_vi.endswith("khô")


async def test_unaccented_query_still_folds(foods_session):
    await seed(foods_session, foods=ACCENT_FOODS)
    names = [m.food.name_vi for m in await search_foods(foods_session, "thit bo kho")]
    assert names[0] == "Thịt bò khô"


async def test_bi_is_pork_skin_not_squash(foods_session):
    await seed(foods_session, foods=ACCENT_FOODS)
    res = await resolve_food(foods_session, "bì")
    assert res.status == MATCH and res.food.name_vi == "Bì lợn"
    names = [m.food.name_vi for m in await search_foods(foods_session, "bì", limit=10)]
    assert not {"Bí ngô", "Bí đao (bí xanh)"} & set(names)
    names = [m.food.name_vi for m in await search_foods(foods_session, "bí", limit=10)]
    assert {"Bí ngô", "Bí đao (bí xanh)"} <= set(names) and not {"Bì lợn", "Hồng bì"} & set(names)
    assert (await resolve_food(foods_session, "hồng bì")).food.name_vi == "Hồng bì"


async def test_bo_excludes_other_accents(foods_session):
    await seed(foods_session, foods=ACCENT_FOODS)
    names = [m.food.name_vi for m in await search_foods(foods_session, "thịt bò", limit=10)]
    assert "Thịt bò loại I" in names and "Thịt bồ câu ra ràng" not in names
    names = [m.food.name_vi for m in await search_foods(foods_session, "bò", limit=10)]
    assert "Dưa bở" not in names


async def test_cha_lua_is_gio_lua(foods_session):
    await seed(foods_session, foods=ACCENT_FOODS)
    res = await resolve_food(foods_session, "chả lụa")
    assert res.status == MATCH and res.food.name_vi == "Giò lụa"


async def test_half_accented_query_falls_back_to_suggestions(foods_session):
    """Đánh đổi đã duyệt: gõ dấu nửa chừng không còn khớp; vẫn có gợi ý từ từ đúng dấu ("gạo")."""
    await seed(foods_session, foods=ACCENT_FOODS)
    matches = await search_foods(foods_session, "gạo te may")
    assert all(m.is_suggestion for m in matches)


# ── Dữ liệu thật (bảng foods của DB dev, transaction rollback) ────────────────
async def _need_real(db_session) -> None:
    try:
        n = (await db_session.execute(select(Food.id).limit(1))).first()
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Không đọc được bảng foods ({type(exc).__name__})")
    if n is None:
        pytest.skip("Bảng foods chưa có dữ liệu")


async def test_real_thit_kho_is_not_dried_meat(db_session):
    await _need_real(db_session)
    matches = await search_foods(db_session, "thịt kho", limit=10)
    assert not [m for m in matches if not m.is_suggestion]
    assert all(m.food.name_vi not in ("Thịt bò khô", "Thịt trâu khô") for m in matches[:5])
    assert (await resolve_food(db_session, "thịt kho")).status != MATCH


@pytest.mark.parametrize("query,expected", [
    ("bì", "Bì lợn"), ("chả lụa", "Giò lụa"), ("dưa leo", "Dưa chuột"), ("dưa chuột", "Dưa chuột"),
    ("cơm trắng", "Gạo trắng nấu chín (cơm, không muối)"),
])
async def test_real_keywords_resolve(db_session, query, expected):
    await _need_real(db_session)
    res = await resolve_food(db_session, query)
    assert res.status == MATCH and res.food.name_vi == expected, (res.status, res.food, res.choices)


async def test_real_bi_search_has_no_squash(db_session):
    await _need_real(db_session)
    names = [m.food.name_vi for m in await search_foods(db_session, "bì", limit=10)]
    assert names[0] == "Bì lợn"
    assert not [n for n in names if n.startswith("Bí") or n.startswith("Rau bí")]
