"""Cảnh báo theo bệnh lý tự khai báo — nguồn DUY NHẤT cho mọi cảnh báo (API, báo cáo tuần, gợi ý tập, agent).

Mục đích: lưu ý an toàn chung và nhắc hỏi bác sĩ. KHÔNG phải chỉ dẫn điều trị, KHÔNG đổi mục tiêu dinh dưỡng
(BMI/BMR/TDEE/calo/macro luôn tính như người không bệnh) và KHÔNG lọc bài tập (kho bài tập chưa có nhãn
cường độ/tác động/nhóm cơ đủ để lọc).

Mỗi quy tắc PHẢI có `source` (nguồn thật đã kiểm trong kho tài liệu) hoặc để None = DESIGN_RULE.
Bảng cho tài liệu đồ án: `python scripts/export_health_rules.py` (docs/CHI_SO_CAN_CU.md, mục c).
Câu cảnh báo không kèm năm hay định dạng trích dẫn kiểu "WHO (2026)" (lớp chống trích dẫn không nguồn ở
frontend/src/lib/citations.ts sẽ bắt mẫu đó). Không ghi tên bệnh hay ghi chú ra log.
"""
import re
import unicodedata
from dataclasses import dataclass
from typing import Iterable, Literal

from models.profile import MEDICAL_CONDITION_CODES

DESIGN_RULE = "Quy tắc thiết kế, chưa có nguồn lâm sàng"

Domain = Literal["nutrition", "training", "general"]
DOMAINS: tuple[str, ...] = ("nutrition", "training", "general")
DOMAIN_LABELS = {"nutrition": "Dinh dưỡng", "training": "Tập luyện", "general": "Chung"}


@dataclass(frozen=True)
class RuleSource:
    """Nguồn đã kiểm (file trong kho tài liệu và trang chứa câu tương ứng)."""
    short: str          # nhãn ngắn hiển thị trên UI
    title: str
    org: str
    year: int
    page: int
    url: str
    file: str           # đường dẫn trong repo
    updated: str = ""   # ngày cập nhật của tài liệu (chỉ ghi ở bảng xuất, không trả qua API)

    @property
    def citation(self) -> str:
        """Chuỗi nguồn cho API (không kèm năm để agent không chép thành dạng trích dẫn "WHO (năm)")."""
        return f"{self.org}, {self.title}, tr. {self.page}"


WHO_HEALTHY_DIET = RuleSource(
    short="WHO, Healthy diet",
    title="Healthy diet (fact sheet)",
    org="WHO",
    year=2026,
    page=3,
    url="https://www.who.int/news-room/fact-sheets/detail/healthy-diet",
    file="data/knowledge/extra/who_healthy_diet.pdf",
    updated="26/01/2026",
)


@dataclass(frozen=True)
class HealthRule:
    id: str
    domain: Domain
    conditions: tuple[str, ...]      # mã bệnh kích hoạt quy tắc
    message: str                     # không có dấu chấm cuối (nơi hiển thị tự thêm)
    source: RuleSource | None = None  # None = DESIGN_RULE

    @property
    def source_text(self) -> str:
        return self.source.citation if self.source else DESIGN_RULE


HEALTH_RULES: tuple[HealthRule, ...] = (
    # ── Dinh dưỡng ──
    HealthRule(
        "salt", "nutrition", ("cardiovascular", "hypertension", "stroke"),
        "Nên hạn chế muối: WHO khuyến nghị người lớn dùng dưới 5 g muối mỗi ngày; "
        "hãy hỏi bác sĩ về mức phù hợp với bạn",
        WHO_HEALTHY_DIET,
    ),
    HealthRule(
        "sat_fat", "nutrition", ("cardiovascular",),
        "Lưu ý lượng chất béo bão hòa trong bữa ăn; hãy hỏi bác sĩ về chế độ ăn phù hợp",
    ),
    HealthRule(
        "metabolic_diet", "nutrition", ("metabolic",),
        "Cẩn thận khi cắt giảm calo mạnh và chú ý lượng, loại carb trong bữa ăn; "
        "hãy hỏi bác sĩ trước khi thay đổi chế độ ăn",
    ),
    # ── Tập luyện ──
    HealthRule(
        "msk_training", "training", ("musculoskeletal",),
        "Tránh bài có xung lực mạnh (như bật nhảy) và bài dồn tải nặng lên cột sống; "
        "hãy hỏi bác sĩ về bài tập phù hợp",
    ),
    HealthRule(
        "cardio_training", "training", ("cardiovascular",),
        "Giảm cường độ, không tập đến mức tối đa và chỉ tập khi bác sĩ đã cho phép; "
        "dừng tập ngay nếu đau ngực hoặc khó thở",
    ),
    HealthRule(
        "htn_training", "training", ("hypertension",),
        "Tập ở cường độ vừa và tránh nín thở khi nâng vật nặng; hãy hỏi bác sĩ trước khi tập",
    ),
    HealthRule(
        "metabolic_training", "training", ("metabolic",),
        "Theo dõi dấu hiệu hạ đường huyết khi tập; hãy hỏi bác sĩ cách phòng tránh và xử lý",
    ),
    HealthRule(
        "resp_training", "training", ("respiratory",),
        "Tập ở cường độ vừa, khởi động kỹ và mang theo thuốc nếu bác sĩ đã kê; hãy hỏi bác sĩ trước khi tập",
    ),
    HealthRule(
        "stroke_training", "training", ("stroke",),
        "Nên tập khi có người giám sát, chú ý thăng bằng và nguy cơ ngã; hãy hỏi bác sĩ trước khi tập",
    ),
    # ── Chung ──
    HealthRule(
        "other_general", "general", ("other",),
        "Mục tiêu và gợi ý chỉ mang tính tham khảo với tình trạng sức khỏe bạn khai báo; hãy hỏi bác sĩ",
    ),
)


def declared_conditions(raw) -> list[str]:
    """Mã bệnh hợp lệ theo thứ tự chuẩn, không trùng; mã lạ (không qua schema, vd. mã cũ) bị bỏ qua."""
    present = set(raw or [])
    return [code for code in MEDICAL_CONDITION_CODES if code in present]


def warning_out(rule: HealthRule, codes: list[str]) -> dict:
    return {
        "id": rule.id,
        "domain": rule.domain,
        "codes": codes,
        "message": rule.message,
        "source": rule.source_text,
        "source_short": rule.source.short if rule.source else None,
        "source_url": rule.source.url if rule.source else None,
    }


def health_warnings(conditions, domains: Iterable[str] | None = None) -> list[dict]:
    """Cảnh báo áp dụng cho các bệnh đã khai báo, theo thứ tự HEALTH_RULES; mỗi quy tắc xuất một lần.

    `codes` là các bệnh đã khai báo kích hoạt quy tắc (thứ tự chuẩn). `domains` để lọc theo lĩnh vực.
    """
    declared = declared_conditions(conditions)
    wanted = set(domains) if domains is not None else None
    out = []
    for rule in HEALTH_RULES:
        if wanted is not None and rule.domain not in wanted:
            continue
        codes = [c for c in declared if c in rule.conditions]
        if codes:
            out.append(warning_out(rule, codes))
    return out


def rules_table() -> list[dict]:
    """Bảng quy tắc cho tài liệu (dùng bởi scripts/export_health_rules.py)."""
    return [
        {
            "id": r.id,
            "domain": r.domain,
            "conditions": list(r.conditions),
            "message": r.message,
            "source": r.source_text,
            "source_url": r.source.url if r.source else None,
            "source_year": r.source.year if r.source else None,
            "source_updated": r.source.updated if r.source else None,
            "source_file": r.source.file if r.source else None,
        }
        for r in HEALTH_RULES
    ]


# ── Cảnh báo ngữ cảnh thực tế: dị ứng / kiêng cữ & thói quen ăn uống theo ngày ──
def _norm_vn(text: str) -> str:
    """Chuẩn hoá chữ thường, bỏ dấu tiếng Việt (kể cả đ → d) và gom dấu câu thành khoảng trắng."""
    replaced = text.replace("đ", "d").replace("Đ", "d").lower()
    decomposed = "".join(
        ch for ch in unicodedata.normalize("NFD", replaced)
        if unicodedata.category(ch) != "Mn"
    )
    cleaned = re.sub(r"[^a-z0-9]+", " ", decomposed).strip()
    return f" {cleaned} " if cleaned else " "


def _norm_vn_accented(text: str) -> str:
    """Chuẩn hoá chữ thường (NFC), giữ nguyên dấu tiếng Việt để phân biệt các từ ngắn dễ nhầm (cá/cà, bò/bơ)."""
    nfc = unicodedata.normalize("NFC", text.lower())
    cleaned = re.sub(r"[^\w]+", " ", nfc, flags=re.UNICODE).replace("_", " ").strip()
    return f" {cleaned} " if cleaned else " "


def _has_phrase(haystack_norm: str, phrase: str) -> bool:
    needle = _norm_vn(phrase).strip()
    return bool(needle) and f" {needle} " in haystack_norm


_STRICT_ACCENT_WORDS: dict[str, str] = {
    "ca": "cá",
    "bo": "bò",
    "ga": "gà",
    "so": "sò",
    "oc": "ốc",
    "cua": "cua",
    "tom": "tôm",
    "trung": "trứng",
}

_NEGATIVE_CONTEXT: dict[str, tuple[str, ...]] = {
    "ca": ("ca phe", "ca chua", "ca tim", "ca phao", "ca rot", "ca cao", "ca ri", "coca", "ca si"),
    "bo": ("bo dau phong", "bo hat", "trai bo", "qua bo", "sinh to bo", "banh bo", "bo sua", "bo toi"),
    "ga": ("nuoc ga", "ga giuong"),
}


def _matches_kw(raw: str, norm_unaccented: str, norm_accented: str, kw: str) -> bool:
    """So khớp từ khoá an toàn: tránh nhầm 'cà phê' thành 'cá', 'bơ' thành 'bò', 'của' thành 'cua'."""
    neg = _NEGATIVE_CONTEXT.get(kw)
    if neg and any(f" {n} " in norm_unaccented for n in neg):
        # Nếu câu không còn chứa đúng từ có dấu (vd. "cà phê sữa" không có "cá") thì bỏ qua
        strict_word = _STRICT_ACCENT_WORDS.get(kw)
        if not strict_word or f" {strict_word} " not in norm_accented:
            return False
    strict_word = _STRICT_ACCENT_WORDS.get(kw)
    if strict_word and any(ord(ch) > 127 for ch in raw):
        return f" {strict_word} " in norm_accented
    return _has_phrase(norm_unaccented, kw)


_ALLERGEN_GROUPS: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    # (Từ khoá trong dietary_restrictions, từ khoá trong tên món ăn)
    (
        ("hai san", "seafood", "shellfish", "tom cua", "giap xac", "tom", "cua", "muc", "so", "oc", "ngao", "hau"),
        (
            "tom", "cua", "ghe", "muc", "bach tuoc", "oc", "so", "ngao", "ngheu", "hau", "be be", "hai san",
            "mam tom", "mam ruoc", "nuoc mam",
            # Cá biển được xếp vào nhóm hải sản (cá sông/nước ngọt để ở nhóm Cá riêng bên dưới)
            "ca bien", "ca hoi", "ca ngu", "ca thu", "ca nuc", "ca trich", "ca moi", "ca tuyet", "ca com",
            "ca duoi", "ca kiem", "ca chim", "ca mu", "ca hong", "ca bop", "ca trac",
            "shrimp", "prawn", "crab", "lobster", "squid", "octopus", "mussel", "clam", "oyster", "scallop",
            "salmon", "tuna", "mackerel", "sardine", "cod", "anchovy", "snapper", "grouper", "halibut", "herring", "sea bass",
        ),
    ),
    (
        ("ca", "fish", "ca song", "ca nuoc ngot", "ca bien"),
        (
            "ca", "ca bien", "ca hoi", "ca thu", "ca ngu", "ca nuc", "ca trich", "ca moi", "ca tuyet", "ca com",
            "ca ro", "ca chep", "ca loc", "ca qua", "ca tram", "ca basa", "ca dieu hong", "ca tre", "ca hu",
            "ca me", "ca thac lac", "cha ca", "nuoc mam", "mam ca",
            "fish", "salmon", "tuna", "mackerel", "cod", "catfish", "tilapia", "carp",
        ),
    ),
    (
        ("dau phong", "lac", "peanut", "hat", "nut", "tree nut"),
        ("dau phong", "lac", "peanut", "bo dau phong", "hanh nhan", "oc cho", "hat dieu", "almond", "walnut", "cashew"),
    ),
    (
        ("sua", "lactose", "dairy", "bo sua", "pho mai", "milk"),
        ("sua", "pho mai", "cheese", "butter", "whey", "sua chua", "yogurt", "kem tuoi", "milk"),
    ),
    (
        ("trung", "egg"),
        ("trung", "hot ga", "hot vit", "egg", "omelet", "mayonnaise"),
    ),
    (
        ("gluten", "lua mi", "bot mi", "wheat"),
        ("banh mi", "banh my", "bot mi", "mi soi", "mi tom", "mi goi", "pasta", "wheat", "bread", "noodle", "gluten"),
    ),
    (
        ("dau nanh", "dau tuong", "soy"),
        ("dau nanh", "dau phu", "tau hu", "sua dau nanh", "tuong", "tofu", "soy"),
    ),
    (
        ("an chay", "chay", "kieng thit", "vegetarian", "vegan", "thit do"),
        ("thit", "bo", "lon", "heo", "ga", "vit", "suon", "cha lua", "gio lua", "xuc xich", "lap xuong", "beef", "pork", "chicken", "duck", "meat", "bacon", "sausage"),
    ),
    (
        ("thit bo", "beef"),
        ("thit bo", "bo", "pho bo", "beef"),
    ),
    (
        ("thit heo", "thit lon", "pork"),
        ("thit lon", "thit heo", "suon", "cha lua", "gio lua", "lap xuong", "pork", "bacon", "ham"),
    ),
)

_IGNORE_CUSTOM_WORDS = frozenset({"di", "ung", "kieng", "khong", "an", "uong", "tranh", "han", "che", "cac", "mon", "thuc", "pham", "va", "hoac", "voi"})
_SALTY_PROCESSED_HINTS = (
    "muoi", "mam", "nuoc mam", "xuc xich", "lap xuong", "thit nguoi",
    "dua muoi", "ca muoi", "mi an lien", "mi tom", "kho man", "cha lua", "gio lua",
)


def dietary_allergen_warnings(dietary_restrictions: str | None, food_names: Iterable[str]) -> list[dict]:
    """Đối chiếu danh sách món ăn với chuỗi dị ứng / kiêng cữ để phát cảnh báo an toàn tức thì."""
    restriction_text = (dietary_restrictions or "").strip()
    if not restriction_text:
        return []
    restr_norm = _norm_vn(restriction_text)
    restr_acc = _norm_vn_accented(restriction_text)
    foods = [f.strip() for f in food_names if f and f.strip()]
    if not foods:
        return []

    matched_foods: list[str] = []
    seen_foods: set[str] = set()

    # Tách thêm các cụm tuỳ biến theo dấu phẩy / chấm phẩy
    custom_phrases: list[tuple[str, str]] = []
    for raw_part in re.split(r"[,;/\n]+", restriction_text):
        tokens = [t for t in _norm_vn(raw_part).split() if t not in _IGNORE_CUSTOM_WORDS and len(t) >= 2]
        if tokens:
            raw_tokens = [t for t in _norm_vn_accented(raw_part).split() if _norm_vn(t).strip() not in _IGNORE_CUSTOM_WORDS and len(t) >= 2]
            custom_phrases.append((raw_part.strip(), " ".join(raw_tokens or tokens)))

    for food_name in foods:
        f_norm = _norm_vn(food_name)
        f_acc = _norm_vn_accented(food_name)
        hit = False
        for restr_kws, food_kws in _ALLERGEN_GROUPS:
            if any(_matches_kw(restriction_text, restr_norm, restr_acc, rk) for rk in restr_kws):
                if any(_matches_kw(food_name, f_norm, f_acc, fk) for fk in food_kws):
                    hit = True
                    break
        if not hit:
            for raw_part, phrase in custom_phrases:
                unacc = _norm_vn(phrase).strip()
                if not unacc:
                    continue
                if any(ord(ch) > 127 for ch in raw_part) and any(ord(ch) > 127 for ch in food_name):
                    if f" {phrase} " in f_acc:
                        hit = True
                        break
                elif _matches_kw(food_name, f_norm, f_acc, unacc):
                    hit = True
                    break
        if hit and food_name not in seen_foods:
            seen_foods.add(food_name)
            matched_foods.append(food_name)

    if not matched_foods:
        return []
    preview = ", ".join(matched_foods[:3]) + ("..." if len(matched_foods) > 3 else "")
    return [
        {
            "id": "allergy_conflict",
            "domain": "nutrition",
            "codes": ["dietary_restriction"],
            "message": (
                f"Món đã ghi ({preview}) có thể chứa thành phần bạn khai báo kiêng cữ hoặc dị ứng; "
                "hãy kiểm tra kỹ nguyên liệu và hỏi bác sĩ nếu có biểu hiện bất thường"
            ),
            "source": DESIGN_RULE,
            "source_short": None,
            "source_url": None,
        }
    ]


def eating_habit_warnings(
    conditions,
    eaten: dict | None,
    target: dict | None,
    food_names: Iterable[str],
    entries_count: int = 0,
) -> list[dict]:
    """Chiếu thói quen ăn uống thực tế trong ngày với bệnh lý và mục tiêu dinh dưỡng để cảnh báo tức thì."""
    if not entries_count:
        return []
    declared = declared_conditions(conditions)
    declared_set = set(declared)
    eaten = eaten or {}
    target = target or {}
    out: list[dict] = []

    def _add(wid: str, codes: list[str], message: str) -> None:
        out.append({
            "id": wid,
            "domain": "nutrition",
            "codes": codes,
            "message": message,
            "source": DESIGN_RULE,
            "source_short": None,
            "source_url": None,
        })

    # 1. Món nhiều muối / chế biến sẵn khi có bệnh tim mạch, tăng huyết áp, đột quỵ
    salt_codes = [c for c in ("cardiovascular", "hypertension", "stroke") if c in declared_set]
    if salt_codes:
        salty_foods = [
            f.strip() for f in food_names
            if f and f.strip() and any(_has_phrase(_norm_vn(f), kw) for kw in _SALTY_PROCESSED_HINTS)
        ]
        if salty_foods:
            sample = ", ".join(dict.fromkeys(salty_foods[:2]))
            _add(
                "habit_high_sodium",
                salt_codes,
                f"Nhật ký hôm nay có món dễ chứa nhiều muối hoặc chế biến sẵn ({sample}); "
                "nên tiết chế gia vị mặn và hỏi bác sĩ về khẩu phần phù hợp",
            )

    # 2. Tổng chất béo vượt > 15% mục tiêu với bệnh tim mạch
    fat_eaten = eaten.get("fat_g")
    fat_target = target.get("fat_g")
    if "cardiovascular" in declared_set and fat_eaten is not None and fat_target and fat_eaten > fat_target * 1.15:
        _add(
            "habit_high_fat",
            ["cardiovascular"],
            "Lượng chất béo hôm nay đã vượt ngưỡng mục tiêu ngày; "
            "cần lưu ý nguồn chất béo bão hòa và hỏi bác sĩ nếu cần điều chỉnh thực đơn",
        )

    # 3. Bệnh chuyển hóa (tiểu đường): tinh bột vượt > 15% mục tiêu HOẶC ăn quá ít calo (< 45% mục tiêu khi >= 2 món)
    if "metabolic" in declared_set:
        carb_eaten = eaten.get("carb_g")
        carb_target = target.get("carb_g")
        if carb_eaten is not None and carb_target and carb_eaten > carb_target * 1.15:
            _add(
                "habit_high_carb",
                ["metabolic"],
                "Lượng tinh bột (carb) hôm nay đang vượt mức mục tiêu ngày; "
                "nên chia nhỏ bữa, ưu tiên nguồn giàu xơ và hỏi bác sĩ cách theo dõi đường huyết",
            )
        kcal_eaten = eaten.get("energy_kcal")
        kcal_target = target.get("energy_kcal")
        if entries_count >= 2 and kcal_eaten is not None and kcal_target and kcal_eaten < kcal_target * 0.45:
            _add(
                "habit_low_kcal_metabolic",
                ["metabolic"],
                "Tổng năng lượng ghi nhận còn rất thấp so với mục tiêu trong khi bạn có bệnh chuyển hóa; "
                "tránh nhịn đói quá mức để phòng hạ đường huyết và hãy hỏi bác sĩ",
            )

    # 4. Năng lượng ngày vượt > 20% mục tiêu (cảnh báo thói quen ăn vượt mức chung)
    kcal_eaten = eaten.get("energy_kcal")
    kcal_target = target.get("energy_kcal")
    if kcal_eaten is not None and kcal_target and kcal_eaten > kcal_target * 1.2:
        _add(
            "habit_calorie_surplus",
            declared or ["general"],
            "Tổng năng lượng hôm nay đã vượt hơn 20% so với mục tiêu ngày; "
            "bạn có thể cân đối lại khẩu phần các bữa còn lại",
        )

    return out


def contextual_meal_warnings(
    conditions,
    dietary_restrictions: str | None,
    eaten: dict | None,
    target: dict | None,
    food_names: Iterable[str],
    entries_count: int = 0,
    domains: Iterable[str] = ("nutrition", "general"),
) -> list[dict]:
    """Tổng hợp cảnh báo bệnh lý nền + cảnh báo dị ứng/kiêng cữ + cảnh báo thói quen ăn uống thực tế."""
    foods = list(food_names)
    base = health_warnings(conditions, domains)
    allergens = dietary_allergen_warnings(dietary_restrictions, foods)
    habits = eating_habit_warnings(conditions, eaten, target, foods, entries_count=entries_count)
    merged: list[dict] = []
    seen_ids: set[str] = set()
    for w in [*allergens, *habits, *base]:
        if w["id"] not in seen_ids:
            seen_ids.add(w["id"])
            merged.append(w)
    return merged
