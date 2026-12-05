"""Cảnh báo món mặn (habit_high_sodium) trong services/health_rules.eating_habit_warnings.

Khớp theo từ/cụm nguyên vẹn, giữ dấu; bỏ qua cụm phủ định ("không muối", "ít muối", "không mặn", "nhạt"...).
Chỉ gọi hàm thuần, không dùng DB hay LLM.
"""
import pytest

from services.health_rules import _is_salty_food, eating_habit_warnings


def _sodium(foods, conditions=("hypertension",)):
    out = [w for w in eating_habit_warnings(list(conditions), None, None, foods, entries_count=len(foods))
           if w["id"] == "habit_high_sodium"]
    return out[0] if out else None


@pytest.mark.parametrize("food", [
    "Gạo trắng nấu chín (cơm, không muối)",
    "Rau bí luộc (không muối)",
    "Canh rau ít muối",
    "Đậu phụ sốt cà chua, không mặn",
    "Cháo nhạt",
    "Cơm trắng",
    "Muỗi",            # không phải "muối"
    "Mâm cơm",         # không phải "mắm"
])
def test_not_salty(food):
    assert not _is_salty_food(food)
    assert _sodium([food]) is None


@pytest.mark.parametrize("food", [
    "Cá khô", "Mắm tôm", "Dưa muối", "Muối ớt", "Cá kho mặn", "Xúc xích rán", "Tôm biển rang muối",
    "Nước mắm", "Mì tôm", "Lạp xưởng",
])
def test_salty(food):
    assert _is_salty_food(food)
    w = _sodium([food])
    assert w is not None and food in w["message"]


def test_negation_only_covers_its_own_words():
    # "không muối" nằm trong món, nhưng món vẫn có từ mặn khác ngoài cụm phủ định
    assert _is_salty_food("Rau luộc không muối chấm mắm tôm")


def test_unsalted_food_next_to_salty_food_still_warns_for_salty_one():
    w = _sodium(["Gạo trắng nấu chín (cơm, không muối)", "Dưa muối"])
    assert w is not None
    assert "Dưa muối" in w["message"]
    assert "không muối" not in w["message"]


def test_shape_unchanged():
    w = _sodium(["Cá khô"], conditions=("hypertension", "stroke"))
    assert w["id"] == "habit_high_sodium" and w["domain"] == "nutrition"
    assert w["codes"] == ["hypertension", "stroke"]


def test_no_salt_condition_no_warning():
    assert _sodium(["Cá khô"], conditions=("metabolic",)) is None
