"""Unit tests cho metrics_service (các hàm tính toán thuần BMI, BMR, TDEE, Calo, Macro)."""
import pytest
from services.metrics_service import (
    calculate_bmi,
    calculate_bmr,
    calculate_tdee,
    calculate_target_calories,
    calculate_macros,
    calculate_user_metrics,
)


def test_case_1_male_weight_loss():
    """Ca 1: Nam, 22 tuổi, 180 cm, 78 kg, vận động nhẹ (light), giảm cân (weight_loss).

    Mục tiêu:
    BMI ≈ 24.1, BMR = 1800, TDEE = 2475, calo mục tiêu ≈ 2104,
    protein = 156 g, chất béo ≈ 58 g, carb ≈ 239 g (+-1).
    """
    res = calculate_user_metrics(
        age=22,
        gender="male",
        height_cm=180.0,
        weight_kg=78.0,
        activity_level="light",
        fitness_goal="weight_loss",
    )

    assert abs(res.bmi - 24.1) <= 0.1
    assert res.bmi_category == "Bình thường"
    assert res.bmr == 1800.0
    assert res.tdee == 2475.0
    assert res.target_calories == 2104
    assert res.calorie_floor_applied is False
    assert res.protein_g == 156
    assert abs(res.fat_g - 58) <= 1
    assert abs(res.carb_g - 239) <= 1


def test_case_2_female_maintenance():
    """Ca 2: Nữ, 30 tuổi, 165 cm, 60 kg, ít vận động (sedentary), duy trì (maintenance).

    Mục tiêu:
    BMI ≈ 22.0, BMR ≈ 1320, TDEE ≈ 1584, calo mục tiêu ≈ 1584.
    """
    res = calculate_user_metrics(
        age=30,
        gender="female",
        height_cm=165.0,
        weight_kg=60.0,
        activity_level="sedentary",
        fitness_goal="maintenance",
    )

    assert abs(res.bmi - 22.0) <= 0.1
    assert res.bmi_category == "Bình thường"
    assert abs(res.bmr - 1320.0) <= 1.0  # 1320.25
    assert abs(res.tdee - 1584.0) <= 1.0  # 1584.3
    assert res.target_calories == 1584
    assert res.calorie_floor_applied is False
    # Protein: 60 * 1.6 = 96g
    assert res.protein_g == 96


def test_case_3_female_calorie_floor_applied():
    """Ca 3: Nữ, 25 tuổi, 150 cm, 45 kg, ít vận động (sedentary), giảm cân (weight_loss).

    BMR = 10*45 + 6.25*150 - 5*25 - 161 = 1101.5
    TDEE = 1101.5 * 1.2 = 1321.8
    Calo tính ra: 1321.8 * 0.85 = 1123.53 (~ 1124 kcal) < sàn nữ 1200 kcal.
    -> Phải nâng lên 1200 kcal và cờ calorie_floor_applied = True.
    """
    res = calculate_user_metrics(
        age=25,
        gender="female",
        height_cm=150.0,
        weight_kg=45.0,
        activity_level="sedentary",
        fitness_goal="weight_loss",
    )

    assert abs(res.bmr - 1101.5) <= 0.1
    assert abs(res.tdee - 1321.8) <= 0.1
    assert res.target_calories == 1200
    assert res.calorie_floor_applied is True


def test_endurance_goal():
    """Test mục tiêu endurance (sức bền): calo = TDEE, protein = 1.6 g/kg."""
    res = calculate_user_metrics(
        age=28,
        gender="male",
        height_cm=175.0,
        weight_kg=70.0,
        activity_level="active",
        fitness_goal="endurance",
    )

    # BMR = 10*70 + 6.25*175 - 5*28 + 5 = 700 + 1093.75 - 140 + 5 = 1658.75
    # TDEE = 1658.75 * 1.725 = 2861.34375 -> round = 2861
    assert abs(res.bmr - 1658.75) <= 0.1
    assert abs(res.tdee - 2861.34) <= 0.1
    assert res.target_calories == round(res.tdee)
    # Protein: 70 * 1.6 = 112g
    assert res.protein_g == 112


def test_gender_other_and_floor():
    """Test giới tính other: hằng số -78, sàn calo 1350."""
    # BMR = 10*60 + 6.25*160 - 5*30 - 78 = 600 + 1000 - 150 - 78 = 1372.0
    bmr = calculate_bmr(weight_kg=60.0, height_cm=160.0, age=30, gender="other")
    assert bmr == 1372.0

    # Test khi calo thấp bị chạm sàn 1350 của 'other'
    target_cal, floor_applied = calculate_target_calories(
        tdee=1400.0, fitness_goal="weight_loss", gender="other"
    )
    # 1400 * 0.85 = 1190 < 1350 -> nâng lên 1350
    assert target_cal == 1350
    assert floor_applied is True


def test_bmi_categories():
    """Kiểm tra phân loại BMI đầy đủ 4 mức."""
    # Thiếu cân (< 18.5)
    bmi, cat = calculate_bmi(height_cm=175.0, weight_kg=50.0)
    assert bmi == 16.3
    assert cat == "Thiếu cân"

    # Bình thường (18.5 - 24.9)
    bmi, cat = calculate_bmi(height_cm=175.0, weight_kg=65.0)
    assert bmi == 21.2
    assert cat == "Bình thường"

    # Thừa cân (25.0 - 29.9)
    bmi, cat = calculate_bmi(height_cm=175.0, weight_kg=80.0)
    assert bmi == 26.1
    assert cat == "Thừa cân"

    # Béo phì (>= 30.0)
    bmi, cat = calculate_bmi(height_cm=175.0, weight_kg=100.0)
    assert bmi == 32.7
    assert cat == "Béo phì"


def test_invalid_inputs_raise_errors():
    """Kiểm tra validation lỗi tham số không hợp lệ."""
    with pytest.raises(ValueError, match="Chiều cao và cân nặng phải lớn hơn 0"):
        calculate_bmi(height_cm=0, weight_kg=70)

    with pytest.raises(ValueError, match="Giới tính không hợp lệ"):
        calculate_bmr(weight_kg=70, height_cm=170, age=25, gender="unknown")

    with pytest.raises(ValueError, match="Mức vận động không hợp lệ"):
        calculate_tdee(bmr=1500, activity_level="extreme")

    with pytest.raises(ValueError, match="Mục tiêu không hợp lệ"):
        calculate_target_calories(tdee=2000, fitness_goal="invalid_goal", gender="male")


def test_bmi_asia_categories_and_references():
    """Kiểm tra phân loại BMI WHO Châu Á (WPRO/IDI 2000) và danh mục tài liệu căn cứ."""
    from services.metrics_service import calculate_bmi_asia_category, get_health_metrics_references

    assert calculate_bmi_asia_category(17.9) == "Thiếu cân"
    assert calculate_bmi_asia_category(22.0) == "Bình thường"
    assert calculate_bmi_asia_category(24.1) == "Có nguy cơ"
    assert calculate_bmi_asia_category(26.1) == "Béo phì"

    refs = get_health_metrics_references()
    assert len(refs) >= 7
    assert {r["key"] for r in refs} >= {
        "bmi_global",
        "bmi_asia",
        "bmr",
        "tdee",
        "target_calories",
        "macros",
        "physical_activity",
    }


# ── BMI châu Á – Thái Bình Dương và căn cứ tài liệu (chép tay và chỉnh từ Coxiety/FitAiHelper@f097112) ──
@pytest.mark.parametrize("bmi, label", [
    (14.0, "Thiếu cân"), (18.4, "Thiếu cân"), (18.5, "Bình thường"), (22.9, "Bình thường"),
    (23.0, "Có nguy cơ"), (24.1, "Có nguy cơ"), (24.9, "Có nguy cơ"), (25.0, "Béo phì"), (31.0, "Béo phì"),
])
def test_bmi_asia_category_thresholds(bmi, label):
    from services.metrics_service import calculate_bmi_asia_category
    assert calculate_bmi_asia_category(bmi) == label


def test_bmi_asia_category_never_says_thua_can():
    from services.metrics_service import calculate_bmi_asia_category
    labels = {calculate_bmi_asia_category(x / 10) for x in range(100, 400)}
    assert "Thừa cân" not in labels and labels == {"Thiếu cân", "Bình thường", "Có nguy cơ", "Béo phì"}


def test_sample_profile_numbers_unchanged_and_has_asia_label():
    """Thêm nhãn châu Á không đổi con số nào của hồ sơ mẫu (2104 / 156 / 58 / 240)."""
    res = calculate_user_metrics(age=22, gender="male", height_cm=180.0, weight_kg=78.0,
                                 activity_level="light", fitness_goal="weight_loss")
    assert (res.target_calories, res.protein_g, res.fat_g, res.carb_g) == (2104, 156, 58, 240)
    assert res.bmi == 24.1 and res.bmi_category == "Bình thường" and res.bmi_asia_category == "Có nguy cơ"


def test_bmi_asia_uses_rounded_bmi_like_who_label():
    # 22,96 làm tròn 23,0 → cùng quy ước với nhãn WHO (xét trên số đã làm tròn)
    h = 180.0
    w = 22.96 * (h / 100) ** 2
    res = calculate_user_metrics(age=30, gender="male", height_cm=h, weight_kg=w,
                                 activity_level="light", fitness_goal="maintenance")
    assert res.bmi == 23.0 and res.bmi_asia_category == "Có nguy cơ"


def test_health_metrics_references_complete():
    from services.metrics_service import HEALTH_METRICS_REFERENCES, get_health_metrics_references
    refs = get_health_metrics_references()
    assert [r["key"] for r in refs] == ["bmi_global", "bmi_asia", "bmr", "tdee", "target_calories", "macros",
                                        "physical_activity"]
    fields = {"key", "metric", "formula", "source_title", "authors_org", "year", "identifier", "url", "notes"}
    for r in refs:
        assert set(r) == fields
        assert isinstance(r["year"], int) and 1900 < r["year"] < 2100
        assert r["url"].startswith("https://")
        assert all(isinstance(r[k], str) and r[k].strip() for k in fields - {"year"})
    # Nhãn châu Á trong căn cứ khớp nhãn tính toán
    assert "23.0–24.9 Có nguy cơ" in refs[1]["formula"] and "Thừa cân" not in refs[1]["formula"]
    # Trả bản sao: sửa kết quả không đổi hằng số
    refs[0]["url"] = "x"
    assert HEALTH_METRICS_REFERENCES[0]["url"].startswith("https://")


def test_profile_summary_has_asia_label_but_no_references():
    """Đầu ra calc_body_metrics có nhãn châu Á; căn cứ chỉ trả qua API (không làm dài đầu ra công cụ)."""
    from types import SimpleNamespace
    from services.metrics_service import profile_metrics_summary
    s = profile_metrics_summary(SimpleNamespace(age=22, gender="male", height_cm=180.0, weight_kg=78.0,
                                                activity_level="light", fitness_goal="weight_loss",
                                                medical_conditions=[]))
    assert s["bmi_asia_category"] == "Có nguy cơ" and s["bmi_category"] == "Bình thường"
    assert "references" not in s and s["health_warnings"] == []


# ── Thang BMI để hiển thị (bmi_scales): phải khớp tuyệt đối với hai hàm phân loại ──
def _band_for(scale: dict, bmi: float) -> dict:
    found = [b for b in scale["bands"]
             if (b["min"] is None or bmi >= b["min"]) and (b["max"] is None or bmi < b["max"])]
    assert len(found) == 1, f"BMI {bmi} phải thuộc đúng một mức của thang {scale['key']}"
    return found[0]


def test_bmi_scales_match_classifiers_everywhere():
    """Mọi BMI 10,0–45,0 (bước 0,1, có cả hai phía từng ngưỡng): mức chứa BMI trên thang có đúng nhãn mà
    calculate_bmi (WHO) / calculate_bmi_asia_category trả về → huy hiệu giao diện luôn khớp một mức (không xám)."""
    from services.metrics_service import calculate_bmi, calculate_bmi_asia_category, get_bmi_scales
    scales = {s["key"]: s for s in get_bmi_scales()}
    assert list(scales) == ["asia", "global"]
    for tenth in range(100, 451):
        bmi = tenth / 10
        assert _band_for(scales["asia"], bmi)["label"] == calculate_bmi_asia_category(bmi)
        # chiều cao 100 cm → BMI = cân nặng
        assert _band_for(scales["global"], bmi)["label"] == calculate_bmi(100.0, bmi)[1]


def test_bmi_scales_shape_and_asia_at_risk_label():
    from services.metrics_service import BMI_ASIA_AT_RISK, get_bmi_scales
    for s in get_bmi_scales():
        bands = s["bands"]
        assert [b["level"] for b in bands] == ["under", "normal", "risk", "high"]
        assert bands[0]["min"] is None and bands[-1]["max"] is None
        assert all(a["max"] == b["min"] for a, b in zip(bands, bands[1:])), "các mức phải nối liền"
        labels = [b["label"] for b in bands]
        assert len(set(labels)) == 4
    asia, glob = get_bmi_scales()
    assert asia["bands"][2]["label"] == BMI_ASIA_AT_RISK == "Có nguy cơ"
    assert "Thừa cân" not in [b["label"] for b in asia["bands"]]
    assert [b["min"] for b in asia["bands"][1:]] == [18.5, 23.0, 25.0]
    assert [b["min"] for b in glob["bands"][1:]] == [18.5, 25.0, 30.0]


def test_bmi_scales_copy_does_not_leak_mutation():
    from services.metrics_service import get_bmi_scales
    get_bmi_scales()[0]["bands"][0]["label"] = "x"
    assert get_bmi_scales()[0]["bands"][0]["label"] == "Thiếu cân"
