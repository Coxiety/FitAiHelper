"""G9: prompt tách thành phần chính / đồ ăn kèm, tự chọn mục cho quét ảnh, khẩu phần mặc định, món gộp.

KHÔNG gọi Gemini: mô hình giả (FakeVision của test_meal_vision). Ca ảnh cơm tấm sườn nướng dùng bảng foods thật của
DB dev (có G8) trong transaction tự rollback; thiếu dữ liệu → SKIP.
"""
import json
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from models.food import Food
from services import meal_vision as mv
from services.foods.lookup import MATCH_ALL_WORDS, MATCH_EXACT, FoodMatch
from services.foods.preparation import FoodPreparation
from services.foods.sources import ADMIN_MANUAL, USDA_SR, VN2007
from tests.test_meal_vision import client, fake, login, meal_count, png_bytes, post_photo  # noqa: F401


def reply(dish_name, items, extras=()):
    return json.dumps({"photo_type": "dish", "dish_name": dish_name, "extras": list(extras), "items": [
        {"name_vi": n, "cooking": c, "portion": p, "estimated_grams": g} for n, c, p, g in items]}, ensure_ascii=False)


COM_TAM = reply("cơm tấm sườn", [
    ("cơm trắng", "không rõ", "1 đĩa", 200), ("sườn", "nướng", "1 miếng", 120),
    ("trứng", "chiên", "1 quả", 50), ("dưa chuột", "sống", "vài lát", 30),
], extras=["đồ chua", "nước chấm", "mỡ hành", "đồ chua"])


# ── Đọc câu trả lời (thuần) ──────────────────────────────────────────────────
def test_parse_new_format_composes_query_and_keeps_extras_as_notes():
    out = mv.parse_reply(COM_TAM)
    assert out.dish_name == "cơm tấm sườn"
    assert [(i.name, i.cooking, i.query) for i in out.items] == [
        ("cơm trắng", "không rõ", "cơm trắng"), ("sườn", "nướng", "sườn nướng"),
        ("trứng", "chiên", "trứng chiên"), ("dưa chuột", "sống", "dưa chuột")]
    assert out.extras == ["đồ chua", "nước chấm", "mỡ hành"]                       # bỏ trùng
    assert all(i.grams_source == "model" for i in out.items)


@pytest.mark.parametrize("name,cooking,query", [
    ("1 bát cơm trắng", None, "cơm trắng"), ("200g thịt lợn", "luộc", "thịt lợn luộc"),
    ("sườn nướng", "nướng", "sườn nướng"), ("thịt", "kho", "thịt kho"), ("rau muống", "xào", "rau muống xào"),
    ("gà", "nướng bằng than", "gà"),                                                # cách nấu lạ → bỏ
])
def test_name_cleanup_and_cooking(name, cooking, query):
    raw = json.dumps({"photo_type": "dish", "items": [{"name_vi": name, "cooking": cooking, "estimated_grams": 100}]})
    assert mv.parse_reply(raw).items[0].query == query


@pytest.mark.parametrize("name,grams,label", [
    ("cơm trắng", 150, "1 bát"), ("xôi", 150, "1 bát"), ("phở bò", 300, "1 tô (phần sợi)"), ("canh chua", 250, "1 bát"),
    ("trứng", 50, "1 quả"), ("sườn", 100, "1 phần"), ("cá", 100, "1 phần"), ("dưa chuột", 50, "1 phần nhỏ"),
    ("cà phê sữa", 50, "1 phần nhỏ"), ("bánh flan", 100, "1 phần"),
])
def test_default_portions(name, grams, label):
    assert mv.default_portion(name) == (grams, label)


def test_prompt_rules():
    p = mv.VISION_PROMPT
    assert '"extras"' in p and '"cooking"' in p and '"dish_name"' in p and "không rõ" in p
    assert "KHÔNG đưa vào \"items\"" in p and "NHÌN THẤY" in p
    assert "sườn nướng" in p and "trứng ốp la" in p and "thịt kho" not in p and "bò kho" not in p
    assert "{names}" not in p and "Ghi chú" not in p and "nutrition_label" not in p


# ── Thứ tự tự chọn (thuần, mục giả) ──────────────────────────────────────────
def m(name, code=VN2007, prep="unknown", level=MATCH_ALL_WORDS, suggestion=False, fid=None):
    food = SimpleNamespace(id=fid or abs(hash(name)) % 10**6, name_vi=name, source=SimpleNamespace(code=code),
                           preparation=FoodPreparation(prep))
    return FoodMatch(food=food, level=level, is_suggestion=suggestion)


def item(query, cooking=None):
    return mv.DetectedItem(query=query, display_name=query, estimated_grams=100, name=query, cooking=cooking)


def test_rank_prefers_source_order_and_puts_approx_and_tu_farm_last():
    picked = mv._ranked_pick(item("cá tra"), [
        m("Cá tra (Tu Farm)", ADMIN_MANUAL), m("Cá da trơn (gần đúng cá tra: loài khác)", USDA_SR, "cooked"),
        m("Cá tra kho", ADMIN_MANUAL, "cooked")])
    assert picked.food.name_vi == "Cá tra kho"
    picked = mv._ranked_pick(item("sườn"), [m("Cơm sườn nướng", ADMIN_MANUAL, "cooked"), m("Sườn lợn")])
    assert picked.food.name_vi == "Sườn lợn"
    picked = mv._ranked_pick(item("thịt"), [m("Thịt Y", USDA_SR, "cooked"), m("Thịt X", level=MATCH_EXACT)])
    assert picked.food.name_vi == "Thịt X"                                         # đúng tên trước nguồn


def test_rank_never_picks_suggestions_raw_or_ties():
    assert mv._ranked_pick(item("thịt kho"), [m("Thịt bò khô", suggestion=True)]) is None
    assert mv._ranked_pick(item("thịt lợn"), [m("Thịt lợn nạc", prep="raw")]) is None
    assert mv._ranked_pick(item("dưa chuột", "sống"), [m("Dưa chuột", prep="raw")]).food.name_vi == "Dưa chuột"
    assert mv._ranked_pick(item("sườn nướng"), [m("Sườn lợn", prep="unknown")]) is None   # nói đã nấu → phải cooked
    assert mv._ranked_pick(item("cơm tấm"), [m("Cơm tấm sườn", ADMIN_MANUAL, "cooked", fid=1),
                                             m("Cơm tấm bì chả", ADMIN_MANUAL, "cooked", fid=2)]) is None
    assert mv._ranked_pick(item("thịt"), [m("Thịt", level=2)]) is None            # chỉ khớp đầu từ


# ── Ảnh cơm tấm sườn nướng (mô hình giả, bảng foods thật) ────────────────────
async def _need_g8(db_session):
    try:
        found = (await db_session.execute(select(Food.id).where(Food.source_ref == "167827"))).first()
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Không đọc được bảng foods ({type(exc).__name__})")
    if found is None:
        pytest.skip("Bảng foods chưa có dữ liệu G8 (USDA 167827)")


async def test_com_tam_photo_picks_each_component(client, fake, db_session):
    await _need_g8(db_session)
    fake.reply = COM_TAM
    headers, uid = await login(client)
    res = await post_photo(client, headers, png_bytes())
    assert res.status_code == 200, res.text
    body = res.json()
    got = [(i["query"], i["status"], i["pick_reason"], i["food"] and (i["food"]["source"]["code"], i["food"]["source"]["ref"]))
           for i in body["items"]]
    assert got == [
        ("cơm trắng", "match", "exact", (USDA_SR, "169757")),
        ("sườn nướng", "match", "exact", (USDA_SR, "167827")),
        ("trứng chiên", "match", "exact", (USDA_SR, "173423")),
        ("dưa chuột", "match", "exact", (VN2007, "4027")),
    ], got
    # Không có mục "gần giống" nào được chọn sẵn; số gam giữ theo mô hình, có ghi chú ước lượng
    assert all(not i["food"]["is_suggestion"] for i in body["items"])
    assert [i["estimated_grams"] for i in body["items"]] == [200, 120, 50, 30]
    assert body["dish_name"] == "cơm tấm sườn"
    assert body["extras"] == ["đồ chua", "nước chấm", "mỡ hành"] and body["extras_note"] == mv.EXTRAS_NOTE
    dish = body["dish_options"]
    assert dish and dish[0]["food"]["source"]["code"] == ADMIN_MANUAL and dish[0]["food"]["name_vi"].startswith("Cơm tấm sườn")
    assert dish[0]["serving_grams"] == 400.0 and dish[0]["serving_label"] == "1 đĩa ≈ 400 g"
    assert await meal_count(db_session, uid) == 0                                   # chưa ghi gì


async def test_photo_thit_kho_and_ambiguous_are_not_picked(client, fake, db_session):
    await _need_g8(db_session)
    fake.reply = reply("", [("thịt", "kho", "1 bát", 150), ("bơ", "không rõ", "1 miếng", 20),
                            ("cá", "không rõ", "1 khúc", None)])
    headers, _ = await login(client)
    body = (await post_photo(client, headers, png_bytes())).json()
    kho, bo, ca = body["items"]
    assert kho["status"] == "not_found" and kho["food"] is None and kho["note"] == mv.NOT_IN_DATA_NOTE
    assert all(o["is_suggestion"] for o in kho["options"])                          # chỉ hiện trong "Đổi"
    assert bo["status"] == "choose" and bo["food"] is None and "nhiều nghĩa" in bo["note"]
    assert ca["grams_source"] == "default" and ca["estimated_grams"] == 100
    assert body["dish_name"] is None and body["dish_options"] == []


async def test_photo_approximate_species_is_labelled(client, fake, db_session):
    await _need_g8(db_session)
    fake.reply = reply("", [("cá tra", "không rõ", "1 khúc", 120)])
    headers, _ = await login(client)
    [it] = (await post_photo(client, headers, png_bytes())).json()["items"]
    if it["status"] == "match" and it["approximate"]:
        assert it["note"] == mv.APPROX_NOTE and "gần đúng" in it["food"]["name_vi"]
    else:                                                     # bảng có mục cá tra đúng loài (ưu tiên hơn)
        assert not it["approximate"]


# ── Món gộp chỉ ở khối "Ghi cả món", không trong gợi ý "Đổi" của dòng thành phần ─────
def test_composed_dish_criterion_is_shared():
    dish = SimpleNamespace(name_vi="Cơm sườn nướng (1 phần ≈ 400 g)", source=SimpleNamespace(code=ADMIN_MANUAL))
    tu_farm = SimpleNamespace(name_vi="Cá tra (Tu Farm)", source=SimpleNamespace(code=ADMIN_MANUAL))
    usda = SimpleNamespace(name_vi="Cốt lết lợn nướng", source=SimpleNamespace(code=USDA_SR))
    assert mv.is_composed_dish(dish) and not mv.is_composed_dish(tu_farm) and not mv.is_composed_dish(usda)
    assert mv.source_rank(dish) == 2
    opts = mv._options([m("Cơm sườn nướng (1 phần ≈ 400 g)", ADMIN_MANUAL, "cooked"), m("Sườn lợn"),
                        m("Cá tra (Tu Farm)", ADMIN_MANUAL)])
    assert [o.food.name_vi for o in opts] == ["Sườn lợn", "Cá tra (Tu Farm)"]


async def test_com_tam_component_options_have_no_composed_dish(client, fake, db_session):
    await _need_g8(db_session)
    # Bảo đảm ca này thật sự có món gộp trong kết quả tìm của một thành phần (nếu không, test không kiểm gì)
    raw = [mt.food for q in ("cơm trắng", "sườn nướng", "trứng chiên", "dưa chuột") for mt in await mv._search(db_session, q)]
    if not any(mv.is_composed_dish(f) for f in raw):
        pytest.skip("Bảng foods không có món gộp khớp các thành phần cơm tấm")
    fake.reply = COM_TAM
    headers, _ = await login(client)
    body = (await post_photo(client, headers, png_bytes())).json()
    leaked = [(i["query"], o["name_vi"]) for i in body["items"] for o in i["options"]
              if o["source"]["code"] == ADMIN_MANUAL and "(Tu Farm)" not in o["name_vi"]]
    assert leaked == []
    dish = body["dish_options"]                                                    # khối "Ghi cả món" vẫn còn
    assert dish and all(d["food"]["source"]["code"] == ADMIN_MANUAL for d in dish)
    assert dish[0]["food"]["name_vi"].startswith("Cơm tấm sườn")
