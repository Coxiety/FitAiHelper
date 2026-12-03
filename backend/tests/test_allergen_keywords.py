"""Lát A1: cảnh báo kiêng cữ / dị ứng theo từ khoá trong tên món (services/health_rules.dietary_allergen_warnings).

Chỉ gọi hàm thuần, không dùng DB hay LLM.
"""
import pytest

from services.health_rules import dietary_allergen_warnings


def _flagged(restriction: str, food: str) -> bool:
    return bool(dietary_allergen_warnings(restriction, [food]))


# ── Kiêng "cá": tên món giữ dấu, "cà" không phải "cá" ─────────────────────────
@pytest.mark.parametrize("food", ["Cà phê sữa đá", "Cà chua", "Cà rốt"])
def test_fish_does_not_match_ca_with_grave_accent(food):
    assert not _flagged("cá", food)


@pytest.mark.parametrize("food", ["Cá hồi", "Chả cá"])
def test_fish_matches_whole_word_ca(food):
    assert _flagged("cá", food)


# ── Kiêng "hải sản": kích hoạt cả nhóm có vỏ và nhóm cá ──────────────────────
@pytest.mark.parametrize("food", ["Tôm biển", "Bánh canh cua", "Mực xào", "Cá hồi"])
def test_seafood_covers_shellfish_and_fish(food):
    assert _flagged("hải sản", food)


@pytest.mark.parametrize("food", ["Sô cô la", "Óc heo", "Mục nhĩ", "Cà phê"])
def test_seafood_no_false_positive_on_similar_words(food):
    assert not _flagged("hải sản", food)


def test_dairy_matches_sua_chua():
    assert _flagged("sữa", "Sữa chua")


# ── Kiêng cữ gõ không dấu vẫn tìm được nhóm ──────────────────────────────────
@pytest.mark.parametrize("restriction", ["hai san", "Dị ứng hai san", "tom"])
def test_unaccented_restriction_still_finds_group(restriction):
    assert _flagged(restriction, "Tôm biển")


def test_unaccented_hai_san_also_activates_fish():
    assert _flagged("hai san", "Cá hồi")
    assert not _flagged("hai san", "Cà phê")


# ── Điểm 1: kiêng cữ CÓ dấu thì so có dấu ────────────────────────────────────
def test_accented_ca_phe_restriction_does_not_activate_fish_group():
    assert not _flagged("cà phê", "Cá hồi")
    assert not _flagged("Kiêng cà phê", "Chả cá")
    # nhưng cụm có dấu tự gõ vẫn khớp đúng món có cụm đó
    assert _flagged("cà phê", "Cà phê sữa đá")


# ── Điểm 2: cụm tự gõ không dấu dài hơn 3 ký tự khớp nguyên từ với tên món đã bỏ dấu ──
def test_unaccented_custom_phrase_matches_food_without_marks():
    assert _flagged("hanh nhan", "Hạnh nhân rang")
    assert _flagged("khoai mon", "Chè khoai môn")


def test_unaccented_custom_phrase_known_risk_hanh_matches_hanh_nhan():
    # Rủi ro đã ghi trong docs/PROJECT_STATE.md: "hanh" (ý là hành) khớp cả "Hạnh nhân"
    assert _flagged("hanh", "Hạnh nhân rang")
    # Gõ có dấu thì không còn nhầm
    assert not _flagged("hành", "Hạnh nhân rang")
    assert _flagged("hành", "Phở bò hành lá")


def test_short_unaccented_custom_phrase_only_finds_group():
    # "ca" (≤ 3 ký tự, không dấu) không khớp thẳng "Cà phê"; nó chỉ tìm nhóm cá
    assert not _flagged("ca", "Cà phê")
    assert _flagged("ca", "Cá hồi")


def test_whole_word_only_not_substring():
    assert not _flagged("tôm", "Tômato")  # không khớp chuỗi con
    assert not _flagged("sò", "Sô cô la")


# ── Nội dung cảnh báo ────────────────────────────────────────────────────────
def test_message_names_matched_word_and_declared_text():
    [w] = dietary_allergen_warnings("Dị ứng hải sản", ["Tôm biển", "Cơm trắng"])
    assert w["id"] == "allergy_conflict"
    assert w["domain"] == "nutrition"
    assert w["message"].startswith('Món "Tôm biển" có từ "tôm" trùng với điều bạn khai: hải sản')
    assert "Cơm trắng" not in w["message"]
    assert "chỉ dựa trên tên món" in w["message"]
    assert not w["message"].endswith(".")  # HealthNotice tự thêm dấu chấm


def test_lists_at_most_three_foods():
    foods = ["Tôm rang", "Cua hấp", "Mực nướng", "Ốc luộc", "Cá kho"]
    [w] = dietary_allergen_warnings("hải sản", foods)
    shown = [f for f in foods if f'"{f}"' in w["message"]]
    assert shown == foods[:3]
    assert "và 2 món khác" in w["message"]


def test_empty_inputs():
    assert dietary_allergen_warnings(None, ["Tôm"]) == []
    assert dietary_allergen_warnings("   ", ["Tôm"]) == []
    assert dietary_allergen_warnings("hải sản", ["", "  "]) == []
    assert dietary_allergen_warnings("hải sản", ["Cơm trắng", "Ức gà luộc"]) == []
