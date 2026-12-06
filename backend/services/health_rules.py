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
# ── Cảnh báo kiêng cữ / dị ứng theo từ khoá trong TÊN MÓN (lát A1, viết lại từ bản của Coxiety/FitAiHelper@62f82ff) ──
# Bản gốc bỏ dấu cả hai phía rồi so chuỗi, nên "cà" khớp "cá", "bơ" khớp "bò", "sô" khớp "sò". Bản này:
# - Phía TÊN MÓN tiếng Việt: giữ dấu tiếng Việt, chỉ khớp nguyên từ hoặc nguyên cụm từ (không khớp chuỗi con).
# - Phía gốc từ/biến thể đa ngữ (Recall-First): sau khi đã trừ các cụm phủ định (_WHOLE_FOOD_NEGATIONS, _GROUP_FOOD_NEGATIONS),
#   đối chiếu thêm gốc từ thực phẩm đa ngữ (EN/FR/DE/ES/PT/IT/PL/AR/RU) và nối chữ châu Âu để không bỏ sót dị ứng ẩn.
# - Phía KIÊNG CỮ người dùng gõ: so từng từ; từ gõ CÓ dấu phải trùng có dấu, từ gõ KHÔNG dấu so với từ khoá đã bỏ dấu
#   (nên "hai san", "tom" vẫn dùng được, còn "cà phê" không kích hoạt nhóm cá).
# Chỉ dựa trên tên món, không biết thành phần thật của món: đây là lưu ý tham khảo, không phải kết luận.

_BEEF_FOODS = ("thịt bò", "bò viên", "bò kho", "bò lúc lắc", "bò bít tết", "bò nướng", "bò xào", "bò sốt", "bò tái",
               "bò nhúng", "bò cuốn", "bò lá lốt", "phở bò", "bún bò", "beef", "steak")
_PORK_FOODS = ("thịt heo", "thịt lợn", "heo", "lợn", "ba chỉ", "ba rọi", "chả lụa", "giò lụa", "giò heo",
               "lạp xưởng", "lạp xường", "thịt nguội", "pork", "bacon", "ham")
_POULTRY_FOODS = ("thịt gà", "gà", "vịt", "ngan", "ngỗng", "chicken", "duck")
_SEAFOOD_DECLARED = ("hải sản", "seafood")

# (nhãn nhóm, từ khoá phía kiêng cữ, từ khoá phía tên món); viết CÓ dấu, viết thường.
_ALLERGEN_GROUPS: tuple[tuple[str, tuple[str, ...], tuple[str, ...]], ...] = (
    (
        "hải sản có vỏ",
        (*_SEAFOOD_DECLARED, "shellfish", "giáp xác", "tôm", "cua", "ghẹ", "mực", "bạch tuộc", "ốc", "sò", "ngao",
         "nghêu", "hến", "hàu"),
        ("tôm", "tôm hùm", "cua", "ghẹ", "mực", "bạch tuộc", "ốc", "sò", "sò điệp", "ngao", "nghêu", "hến", "hàu",
         "mắm tôm", "mắm ruốc", "ruốc", "hải sản", "kimchi", "kim chi",
         "shrimp", "shrimps", "prawn", "prawns", "crab", "crabmeat", "lobster", "squid", "octopus", "mussel", "clam",
         "oyster", "scallop", "shellfish", "seafood", "crevette", "crevettes", "scampi", "langoustine", "krill"),
    ),
    (
        "cá",
        (*_SEAFOOD_DECLARED, "cá", "fish"),
        ("cá", "chả cá", "nước mắm", "mắm nêm", "mắm cá", "mắm", "hải sản", "kimchi", "kim chi",
         "fish", "salmon", "tuna", "mackerel", "anchovy", "anchovies", "sardine", "sardines", "trout",
         "cod", "herring", "tilapia", "catfish", "kipper", "haddock", "halibut", "pollock", "worcestershire",
         "thon", "truite", "maquereau", "thunfisch", "morue", "saumon", "hareng", "anchois", "colin", "cabillaud",
         "seafood"),
    ),
    (
        "đậu phộng",
        ("đậu phộng", "lạc", "peanut", "peanuts", "hạt", "nut", "nuts"),
        ("đậu phộng", "lạc", "bơ đậu phộng", "satay", "sa tế", "pad thai", "pad thái",
         "peanut", "peanuts", "cacahuète", "cacahuètes", "cacahuete", "arachide", "groundnut", "groundnuts",
         "nuts", "mixed nuts", "nut mix", "granola", "protein bar", "rxbar", "nature valley"),
    ),
    (
        "các loại hạt cây",
        ("hạt", "nut", "nuts", "tree nut", "hạnh nhân", "óc chó", "hạt điều", "hạt dẻ", "almond", "walnut",
         "cashew", "hazelnut", "pistachio"),
        ("hạnh nhân", "óc chó", "hạt điều", "hạt dẻ", "hạt dẻ cười", "macca", "almond", "almonds", "walnut",
         "walnuts", "cashew", "cashews", "hazelnut", "hazelnuts", "noisette", "noisettes", "pistachio",
         "pistachios", "pecan", "pecans", "macadamia", "nutella"),
    ),
    (
        "sữa",
        ("sữa", "sữa bò", "lactose", "dairy", "bơ sữa", "phô mai", "milk"),
        ("sữa", "sữa chua", "phô mai", "bơ sữa", "kem tươi", "váng sữa", "trà sữa", "bánh bông lan", "bánh flan",
         "bánh kem", "bánh ngọt", "bánh quy", "sô cô la", "socola",
         "cheese", "cheddar", "mozzarella", "parmesan", "parmigiano", "brie", "camembert", "ricotta", "mascarpone",
         "skyr", "kefir", "butter", "buttermilk", "ghee", "whey", "casein", "lactose", "dairy", "yogurt", "yoghurt",
         "milk", "cream", "ice cream", "chocolate", "chocolat", "cacao", "cocoa", "nutella", "protein bar", "rxbar",
         "biscuit", "biscuits", "cookie", "cookies", "cake", "cakes", "wafer", "wafers", "waffle", "waffles",
         "croissant", "brioche", "muffin", "donut", "madeleine", "madeleines", "pesto", "carbonara", "gratin",
         "lasagna", "pizza", "creamy", "cremy", "uht", "fromage", "lait", "yaourt", "beurre", "crème", "creme"),
    ),
    (
        "trứng",
        ("trứng", "egg", "eggs"),
        ("trứng", "hột gà", "hột vịt", "bánh bông lan", "bánh flan", "bánh kem", "bánh ngọt", "bánh quy", "chả giò",
         "egg", "eggs", "omelet", "omelette", "mayonnaise", "mayo", "aioli", "meringue", "custard", "carbonara",
         "ravioli", "tortelloni", "tortellini", "gnocchi", "quiche", "brioche", "croissant", "waffle", "waffles",
         "pancake", "pancakes", "cake", "cakes", "madeleine", "madeleines", "biscuit", "biscuits", "cookie",
         "cookies", "muffin", "pasta", "noodle", "noodles", "ramen", "pesto", "chocolate", "chocolat", "protein bar",
         "rxbar", "pains au lait", "oeuf", "oeufs"),
    ),
    (
        "gluten",
        ("gluten", "lúa mì", "bột mì", "wheat"),
        ("bánh mì", "bánh mỳ", "bột mì", "lúa mì", "mì tôm", "mì gói", "mì ăn liền", "mì sợi", "mì ý", "bánh quy",
         "bánh ngọt", "bánh bông lan", "nước tương", "xì dầu", "yến mạch",
         "pasta", "spaghetti", "macaroni", "penne", "lasagna", "ravioli", "tortelloni", "tortellini", "noodle",
         "noodles", "ramen", "udon", "pizza", "baguette", "croissant", "brioche", "toast", "sourdough", "cracker",
         "crackers", "cookie", "cookies", "biscuit", "biscuits", "wafer", "wafers", "waffle", "waffles", "pretzel",
         "pretzels", "pancake", "pancakes", "cake", "cakes", "muffin", "muesli", "granola", "oat", "oats", "bran",
         "flakes", "cornflakes", "cereal", "cereals", "céréales", "wholemeal", "wholegrain", "multigrain", "bagel",
         "bagels", "ciabatta", "ciabattin", "biscoff", "tortilla", "pita", "sandwich", "flour", "wheat", "bread",
         "seitan", "couscous", "bulgur", "semolina", "gluten", "soy sauce", "teriyaki", "chocolate", "chocolat",
         "nutella", "farine", "blé", "pains", "pain"),
    ),
    (
        "đậu nành",
        ("đậu nành", "đậu tương", "soy", "soya"),
        ("đậu nành", "đậu tương", "đậu phụ", "đậu hũ", "tàu hũ", "tào phớ", "sữa đậu nành", "nước tương",
         "xì dầu", "sô cô la", "socola", "bánh quy", "bánh ngọt", "mì tôm", "mì gói", "mì ăn liền",
         "tofu", "soy", "soya", "soybean", "soybeans", "soy sauce", "sojasaus", "sauce soja", "soja", "tamari",
         "tempeh", "teriyaki", "edamame", "miso", "chocolate", "chocolat", "cacao", "cocoa", "nutella", "noir",
         "protein bar", "rxbar", "granola", "muesli", "biscuit", "biscuits", "cookie", "cookies", "wafer", "wafers",
         "cake", "cakes", "bread", "brioche", "mayonnaise", "mayo", "margarine", "spread", "ramen", "noodle", "noodles"),
    ),
    (
        "ăn chay",
        ("ăn chay", "chay", "kiêng thịt", "vegetarian", "vegan"),
        ("thịt", *_BEEF_FOODS, *_PORK_FOODS, *_POULTRY_FOODS, "sườn", "xúc xích", "pate", "meat", "sausage"),
    ),
    (
        "thịt đỏ",
        ("thịt đỏ", "red meat"),
        (*_BEEF_FOODS, *_PORK_FOODS, "cừu", "dê", "lamb"),
    ),
    (
        "thịt bò",
        ("thịt bò", "beef"),
        _BEEF_FOODS,
    ),
    (
        "thịt heo",
        ("thịt heo", "thịt lợn", "pork"),
        _PORK_FOODS,
    ),
)

# Gốc từ thực phẩm đa ngữ & biến thể ghép (bản không dấu, không chứa từ tiếng Việt ngắn dễ trùng dấu):
# (các gốc con >=4 ký tự trong tên không dấu, các từ khớp nguyên vẹn). Chỉ quét trên token CHƯA bị phủ định.
_ALLERGEN_STEMS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "hải sản có vỏ": (
        ("shrimp", "prawn", "crevette", "crab", "lobster", "langoust", "scampi", "krill", "squid", "octopus",
         "mussel", "clam", "oyster", "scallop", "shellfish", "seafood", "kimchi"),
        (),
    ),
    "cá": (
        ("salmon", "saumon", "tuna", "thon", "thunfisch", "mackerel", "maquereau", "anchov", "anchois",
         "sardine", "trout", "truite", "cabillaud", "morue", "colin", "herring", "hareng", "tilapia", "catfish",
         "kipper", "haddock", "halibut", "pollock", "worcestershire", "seafood", "ramen", "buldak", "ramyun",
         "kimchi", "brandade", "surimi", "antibes"),
        ("fish", "fishes", "cod"),
    ),
    "đậu phộng": (
        ("peanut", "arachid", "cacahuet", "erdnuss", "groundnut", "satay", "pad thai", "nut bar", "nut crunch",
         "nut mix", "trail mix", "granol", "energy bar", "protein bar", "snicker", "reeses", "toffif",
         "bhujiya", "ramen", "ramyun", "buldak", "chocol", "cacao", "cocoa", "crunch", "merci", "ritter",
         "m&m", "bites", "snack", "chips", "cashew", "macadamia", "aussie", "fruit snacks", "caramel", "nut"),
        ("bar", "bars", "mix"),
    ),
    "sữa": (
        ("milk", "melk", "milch", "mleko", "moloch", "молоч", "حليب", "لبن", "رايب", "جبن", "كيفير", "كريم",
         "lait", "leche", "leite", "latte", "fromag", "frommag", "chees", "cheest", "queso", "queijo", "formagg",
         "kase", "kaese", "kaas", "serek", "krem", "крем", "yogh", "yogur", "yougurt", "yaourt", "iogurt", "joghurt",
         "beurr", "butter", "mantequill", "manteig", "burro", "ghee", "maska", "cream", "crem", "crema", "nata", "smetana",
         "whey", "casein", "lact", "kefir", "skyr", "margar", "mascarp", "ricott", "mozzar", "parmes", "parmig",
         "chedd", "camemb", "emmental", "gouda", "burrat", "feta", "halloumi", "paneer", "suiss", "jben", "jebli",
         "laban", "lben", "leben", "raib", "greek", "grec", "oikos", "activia", "danon", "danet", "kiri", "babybel",
         "vache qui rit", "boursin", "chavroux", "chevr", "moret", "sainte maure", "coulomm", "frais", "faisselle",
         "comte", "philadelphia", "nido", "elmlea", "fairlife", "hipro", "core power", "calin", "yaos", "lurpak",
         "chocol", "cacao", "cocoa", "kakao", "czekolad", "schok", "chok", "chklat", "nutell", "nocciolat", "caram",
         "vanill", "toffee", "fudge", "nougat", "truffl", "marshmallow", "pralin", "weisse", "bianca", "pastry", "pastri",
         "bisc", "cooki", "cake", "gaufre", "waff", "pancak", "crepe", "muffin", "brioch", "croiss", "tart", "galet",
         "sabl", "panetton", "madelein", "shortbread", "palmier", "donut", "wafer", "brownie", "macaron", "merendin",
         "napolitain", "gouter", "grillet", "cracott", "bolach", "macine", "baiocch", "oreo", "biscoff", "loacker",
         "belvita", "ostya", "quatre quarts", "gache", "moelleux", "glac", "ice cream", "gelato", "mouss", "pudding",
         "flan", "custard", "stracciat", "capuccin", "cappuccin", "mocha", "macchiat", "coffee beverage", "doubleshot",
         "torabika", "kinder", "bueno", "ferrero", "snicker", "twix", "raffaell", "daim", "merci", "ritter", "lindt",
         "after eight", "toffif", "capric", "malteser", "werther", "mikado", "protein", "shake", "granol", "muesli",
         "museli", "cereal", "hoops", "flakes", "wheaties", "special k", "miel pops", "crack", "chip", "snack", "crisps",
         "pringle", "pretzel", "popcorn", "thins", "croust", "bites", "crunch", "puff", "ramen", "ramyun", "buldak",
         "noodl", "pasta", "raviol", "lasagn", "alfred", "gratin", "carbonar", "pesto", "pizza", "margherit", "bread",
         "loaf", "toast", "tostad", "sourdough", "baguet", "pain de mie", "viennois", "bagel", "sandwich", "burger",
         "nugget", "breaded", "battered", "soup", "velout", "bisque", "chowder", "ranch", "mayo", "dressing", "sauce",
         "dip", "salsa", "spread", "bouillon", "yeast", "puree", "hollandaise", "brandade", "paille d or", "buche",
         "tresor", "megachok", "gullon", "peripella", "pavot", "bimbo", "almondmilk", "total 0", "total 2", "total 5"),
        ("uht", "bar", "bars", "pie", "pies", "sir", "brie", "edam", "yop", "noir", "pan", "pain", "grec"),
    ),
    "trứng": (
        ("oeuf", "uovo", "uova", "huev", "omelet", "mayo", "majonez", "aioli", "mering", "custard", "flan", "pudding",
         "carbonar", "alfred", "fettucc", "lasagn", "raviol", "tortell", "gnocch", "pasta", "noodl", "ramen", "ramyun",
         "buldak", "quiche", "brioch", "croiss", "panetton", "waff", "gaufre", "pancak", "crepe", "cake", "cupcak",
         "muffin", "browni", "madelein", "bisc", "cooki", "shortbread", "galet", "tart", "pastry", "bread", "sabl",
         "pate", "dressing", "ranch", "whip", "chocol", "cacao", "cocoa", "kakao", "chok", "choco", "glac", "ice cream",
         "mouss", "pesto", "pizza", "margherit", "gratin", "protein bar", "rxbar", "snicker", "twix", "tobleron",
         "merci", "baiocch", "bimbo", "macine", "kinder", "bueno", "ferrero", "merendin", "gouter", "napolitain",
         "ritter", "crack", "crisp", "nugget", "breaded", "bolach", "gache", "молоч", "beurr", "butter", "cream",
         "fromag", "snack", "quatre quarts", "viennois", "brandade", "hollandaise", "chees", "coconut rolls",
         "frischei", "salade", "emmental", "ricott", "croust", "paille d or", "bouillon"),
        ("egg", "eggs", "ovo", "ei", "eier", "pie", "pies", "roll", "rolls", "pan", "pain", "pains", "noir", "pim"),
    ),
    "gluten": (
        ("wheat", "gluten", "flour", "farine", "harina", "mehl", "maka", "قمح", "glal", "orge", "seigl", "avoin",
         "barley", "spelt", "epeautr", "kamut", "semol", "semoul", "couscous", "bulgur", "seitan", "malt", "froment",
         "bread", "baguet", "toast", "tostad", "sourdough", "ciabatt", "focacc", "tortill", "pita", "pitta", "piadina",
         "flatbread", "bagel", "loaf", "loav", "brioch", "croiss", "crack", "crisp", "cracott", "wasa", "krisproll",
         "grillet", "oatcake", "shortbread", "breadstick", "crouton", "stuffing", "popover", "frybread", "biscuit",
         "biscotti", "cooki", "gallet", "galet", "sabl", "cake", "panetton", "madelein", "palmier", "wafer", "waff",
         "gaufre", "pancak", "crepe", "muffin", "donut", "tart", "pastry", "pastri", "crust", "brownie", "macine",
         "baiocch", "merendin", "napolitain", "gouter", "pasta", "spaghett", "macaron", "penne", "lingu", "capell",
         "fettucc", "tagliat", "lasagn", "raviol", "tortell", "gnocch", "noodl", "ramen", "ramyun", "buldak", "udon",
         "soba", "nudeln", "fusilli", "gansettes", "pizza", "margherit", "sandwich", "burger", "cereal", "granol",
         "muesli", "museli", "cruesly", "bran", "flake", "weetabix", "cheerio", "hoops", "wheaties", "special k",
         "miel pops", "coco pops", "shreddies", "smacks", "krispies", "rice snaps", "grapenuts", "grape nuts", "oreo",
         "biscoff", "pringle", "pretzel", "chip", "snack", "thins", "bites", "puff", "crunch", "popp", "loacker",
         "bolach", "croust", "belvita", "mikado", "quatre quarts", "gache", "viennois", "ostya", "digestives",
         "mcvitie", "rich tea", "crumpet", "bloomer", "farmhouse", "dough", "paille d or", "knusper", "vollkorn",
         "roggen", "brot", "hafer", "coron", "trappist", "falafel", "marmit", "vegemit", "yeast", "bovril", "maggi",
         "mustard", "bouillon", "sausag", "tofu", "soy sauce", "soja", "teriyaki", "sauce", "gravy", "roux",
         "breaded", "battered", "nugget", "finger", "tender", "chocol", "cacao", "cocoa", "kakao", "czekolad",
         "schok", "chok", "nutell", "nocciolat", "bueno", "kinder", "ferrero", "snicker", "twix", "daim", "merci",
         "raffaell", "ritter", "toffif", "malteser", "after eight", "protein", "whole grain", "wholemeal", "multigrain",
         "multi-grain", "grains", "pan bimbo", "pan tostado", "velout", "soup", "spread", "beurr", "butter", "crem",
         "cream", "fromag", "chees", "salade", "bhujiya", "caprice", "kochs", "kingsmill", "thin sliced", "солети",
         "молоч", "ricotta", "pate", "zbar"),
        ("ble", "oat", "oats", "rye", "pain", "pains", "pan", "bun", "buns", "roll", "rolls", "wrap", "wraps",
         "pie", "pies", "bar", "bars", "mix", "noir", "tresor", "mie"),
    ),
    "đậu nành": (
        ("soya", "soja", "tofu", "tempeh", "edamame", "miso", "tamari", "teriyaki", "lecithin", "huile", "vegetable oil",
         "chocol", "cacao", "cocoa", "kakao", "czekolad", "schok", "chok", "chklat", "шоколад", "nutell", "nocciolat",
         "bueno", "kinder", "ferrero", "oreo", "biscoff", "snicker", "twix", "raffaell", "daim", "merci", "ritter",
         "lindt", "after eight", "toffif", "loacker", "belvita", "malteser", "mikado", "dubai", "mcvitie", "rich tea",
         "werther", "mordjene", "ostya", "bimbo", "peripella", "bisc", "cooki", "wafer", "cake", "panetton", "brioch",
         "croiss", "shortbread", "oatcake", "gallet", "galet", "sabl", "tart", "muffin", "donut", "pastry", "bread",
         "loaf", "toast", "tostad", "tortill", "piadina", "pita", "pitta", "farmhouse", "bagel", "crack", "crisp",
         "cracott", "grillet", "pretzel", "chip", "snack", "popp", "pringle", "bhujiya", "puff", "crunch", "nacho",
         "thins", "protein", "granol", "muesli", "cereal", "hoops", "flake", "wheaties", "special k", "miel pops",
         "oat boost", "oat drink", "noodl", "ramen", "ramyun", "buldak", "pasta", "raviol", "gnocch", "seitan", "sauce",
         "mayo", "majonez", "margar", "spread", "peanut butter", "creamy", "crunchy", "dressing", "ranch", "whip",
         "dip", "soup", "bouillon", "glac", "ice cream", "mouss", "caram", "vanill", "baiocch", "bolach", "macine",
         "merendin", "gouter", "napolitain", "quatre quarts", "viennois", "madelein", "paille d or", "sausage",
         "kochschink", "patak", "truffl", "butter", "cream", "crem", "crema", "milk", "lait", "nido", "yog", "yoggies",
         "fromag", "chees", "emmental", "velout", "pate", "chicken", "beef", "meat", "tuna", "salade", "brandade",
         "nugget", "wholemeal", "multigrain", "multi-grain", "sourdough", "kingsmill", "elmlea", "caprice", "bhujiya",
         "baked", "sugarfree gum", "patate", "tobleron", "creme", "grecque", "greek"),
        ("soy", "oil", "olio", "pain", "pan", "wrap", "wraps", "bar", "bars", "mix", "noir", "m&m", "roll", "rolls",
         "oat", "oats", "zbar"),
    ),
}

# Các cụm dễ gây nhầm nhóm (vd. "sữa đậu nành", "almond milk", "peanut butter" không phải sữa bò; "pasta sauce" là sốt cà chua).
_GROUP_FOOD_NEGATIONS: dict[str, tuple[str, ...]] = {
    "sữa": (
        "sữa đậu nành", "sữa dừa", "sữa hạnh nhân", "sữa yến mạch", "sữa óc chó", "sữa gạo", "sữa hạt",
        "soy milk", "soymilk", "almond milk", "almondmilk", "coconut milk", "oat milk", "oatmilk",
        "rice milk", "cashew milk", "plant milk", "non dairy", "dairy free", "lactose free",
        "peanut butter", "almond butter", "cashew butter", "hazelnut butter", "nut butter", "seed butter",
        "cocoa butter", "shea butter", "bơ đậu phộng", "bơ hạnh nhân", "bơ hạt điều", "bơ ca cao",
        "cream of tartar", "coconut cream",
    ),
    "gluten": (
        "gluten free", "sans gluten", "không gluten", "pasta sauce", "almond flour", "coconut flour",
        "rice flour", "oat flour",
    ),
    "đậu phộng": (
        "peanut free", "sans arachide", "almond butter", "hazelnut spread",
    ),
}
# Cụm phủ định toàn món: nếu tên món khẳng định không chứa nhóm này thì bỏ qua cả nhóm (vd. "Gluten Free Crackers").
_WHOLE_FOOD_NEGATIONS: dict[str, tuple[str, ...]] = {
    "sữa": ("dairy free", "lactose free", "non dairy", "không sữa"),
    "gluten": ("gluten free", "sans gluten", "không gluten", "pasta sauce"),
    "đậu phộng": ("peanut free", "sans arachide", "almond butter", "hazelnut spread"),
    "trứng": ("egg free", "sans oeuf", "vegan"),
    "đậu nành": ("soy free", "sans soja"),
}

# Từ đệm bỏ khi tách cụm người dùng tự gõ (so theo bản đã bỏ dấu).
_IGNORE_CUSTOM_WORDS = frozenset({"di", "ung", "kieng", "khong", "an", "uong", "tranh", "han", "che", "cac", "mon",
                                  "thuc", "pham", "va", "hoac", "voi", "bi", "duoc"})
# Cụm tự gõ KHÔNG dấu ngắn tới mức này (tính cả khoảng trắng) chỉ dùng để tìm nhóm, không khớp thẳng với tên món.
_SHORT_PLAIN_PHRASE_MAX = 3


def _fold_ligatures(text: str) -> str:
    return text.replace("œ", "oe").replace("æ", "ae").replace("ß", "ss")


def _vn_tokens(text: str) -> list[str]:
    """Tách từ, GIỮ dấu tiếng Việt và bung chữ ghép châu Âu (œ -> oe, æ -> ae, ß -> ss)."""
    normalized = _fold_ligatures(unicodedata.normalize("NFC", text).lower())
    return [t for t in re.split(r"[\W_]+", normalized) if t]


def _strip_vn(token: str) -> str:
    """Bỏ dấu một từ đã viết thường (kể cả đ → d và chữ ghép châu Âu)."""
    decomposed = unicodedata.normalize("NFD", _fold_ligatures(token).replace("đ", "d"))
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def _has_marks(token: str) -> bool:
    return _strip_vn(token) != token


def _find_seq(hay: list[str], needle: list[str], same) -> int:
    """Vị trí đầu tiên `needle` nằm nguyên cụm trong `hay` (so từng từ bằng `same`); -1 nếu không có."""
    n = len(needle)
    for i in range(len(hay) - n + 1):
        if all(same(hay[i + j], needle[j]) for j in range(n)):
            return i
    return -1


def _declared_word_matches(typed: str, keyword: str) -> bool:
    """Từ người dùng gõ khớp từ khoá: có dấu thì phải trùng có dấu; không dấu thì so với từ khoá đã bỏ dấu."""
    return typed == keyword or (not _has_marks(typed) and typed == _strip_vn(keyword))


def _exact(a: str, b: str) -> bool:
    return a == b


# Từ khoá món mặn / chế biến sẵn, khớp theo từ hoặc cụm nguyên vẹn, GIỮ dấu (cùng cách với dietary_allergen_warnings).
# "muối" phủ cả "dưa muối", "cá muối", "rang muối", "muối ớt"; "mắm" phủ "nước mắm", "mắm tôm", "mắm nêm".
_SALTY_PROCESSED_HINTS = (
    # Tiếng Việt
    "muối", "mắm", "mặn", "xúc xích", "lạp xưởng", "lạp xường", "thịt nguội", "mì ăn liền", "mì tôm", "mì gói",
    "chả lụa", "giò lụa", "cá khô", "mực khô", "tôm khô", "khô bò", "khô gà", "khô mực",
    # Tiếng Anh / Quốc tế (thực phẩm chế biến sẵn / ướp muối / đóng gói độ mặn cao)
    "salted", "salt", "sea salt", "cured", "brined", "smoked", "pickled", "jerky", "bacon", "ham", "sausage",
    "sausages", "salami", "pepperoni", "bologna", "frankfurter", "hot dog", "prosciutto", "pastrami",
    "corned beef", "soy sauce", "sojasaus", "sauce soja", "fish sauce", "teriyaki", "ketchup", "mustard",
    "mayonnaise", "pesto", "gravy", "sriracha", "bbq sauce", "barbecue sauce", "dressing", "seasoning",
    "bouillon", "cheese", "cheddar", "parmesan", "parmigiano", "feta", "pizza", "crackers", "cracker",
    "pretzel", "pretzels", "chips", "crisps", "ramen", "buldak", "instant noodle", "instant noodles",
    "sandwich", "biscuit", "biscuits", "olives",
)
# Từ & gốc từ món chế biến sẵn / natri cao đa ngữ (so trên tên không dấu sau khi trừ phủ định).
_SALTY_PLAIN_EXACT = (
    "salt", "salted", "sale", "salee", "salees", "salz", "sel", "sal", "salty", "brine", "brined",
    "cured", "smoked", "fumee", "kippered", "pickled", "pickle", "pickles", "relish", "sauerkraut", "kimchi",
    "jerky", "bacon", "ham", "schinken", "kochschinken", "jambon", "jamon", "prosciutto", "pastrami",
    "sausage", "sausages", "salami", "pepperoni", "bologna", "frankfurter", "frankfurters", "hot dog",
    "corned beef", "bratwurst", "kielbasa", "knackwurst", "knockwurst", "beerwurst", "bockwurst",
    "yachtwurst", "liverwurst", "headcheese", "mortadella", "luncheon", "wiener", "wieners", "spam",
    "pate", "deli", "prepackaged", "rotisserie", "meatballs", "corn dogs", "corn dog", "olive loaf",
    "picnic loaf", "luxury loaf", "beef stick", "chipolatas", "viande des grisons",
    "soy sauce", "sojasaus", "sauce soja", "fish sauce", "oyster sauce", "oyster flavoured sauce",
    "hoisin", "teriyaki", "teriyakisauce", "worcestershire", "ketchup", "catsup", "mustard", "moutarde",
    "mayonnaise", "pesto", "gravy", "sriracha", "bbq", "barbecue", "dressing", "seasoning", "seasoned",
    "bouillon", "sauce", "salsa", "dip", "miso", "wasabi", "tapenade", "capers", "olives", "azeitonas",
    "chutney", "spread", "margarine", "yeast extract", "marmite", "bovril", "chili powder", "paprika",
    "maggi", "tabasco", "masala", "curry", "chicken base", "red hot", "soup", "broth", "chowder", "bisque", "stew",
    "condensed", "canned", "dry mix", "mix", "instant", "ramen", "ramyun", "buldak", "noodles", "noodle",
    "soba", "somen", "chow mein", "stuffing", "unprepared", "ready-to-serve", "ready-to-heat",
    "refrigerated dough", "self-rising", "baking powder", "baking soda", "leavening", "pudding", "puddings",
    "gelatin", "reconstituted", "fast foods", "fast food", "restaurant", "mcdonald", "burger king",
    "wendy", "kfc", "popeyes", "denny", "applebee", "friday", "olive garden", "campbell", "quaker",
    "cheeseburger", "hamburger", "sandwich", "burrito", "quesadilla", "taco", "pizza", "piadina", "panetto",
    "breading", "breaded", "battered", "nuggets", "tenders", "fingers", "strips", "onion rings",
    "hush puppies", "french fries", "french fried", "crispy", "cheese", "cheestrings", "cheddar",
    "parmesan", "parmigiano", "mozzarella", "feta", "emmental", "fromage", "kiri", "babybel", "buche",
    "coulommiers", "vache qui rit", "brie", "whey", "buttermilk", "butter", "mantequilla", "beurre",
    "buttery", "crackers", "cracker", "crispbread", "cracotte", "pretzel", "pretzels", "chips", "crisps",
    "popcorn", "snacks", "snack", "nachos", "cornnuts", "pork skins", "papad", "croutons", "crostini",
    "biscuit", "biscuits", "dinner rolls", "muffins", "muffin", "waffles", "waffle", "pancakes", "pancake",
    "crepes", "tortilla", "tortillas", "tostada", "wraps", "wrap", "pie crust", "popovers", "frybread",
    "breadsticks", "ciabatta", "oatcakes", "krisprolls", "cereal", "cereals", "cheerios", "oatmeal",
    "crunch", "grits", "whole wheat", "froment", "shrimp", "crab", "lobster", "scallop", "clam", "caviar",
    "anchovy", "anchovies", "surimi", "imitation", "seaweed", "wakame", "spirulina", "soy protein", "tofu",
    "rauchertofu", "levure", "ovaltine", "bhujiya", "thins", "pufuleti", "veggie straws", "galletas",
    "peanut butter", "dried", "protein", "cocktail", "proactiv", "hollandaise", "flavored", "flavoured",
    "flavor", "солети", "كريميو", "لذيذ",
)
_SALTY_PLAIN_INFIXES = (
    "fromag", "chees", "schinken", "teriyaki", "soja", "breadstick", "crisp", "crack", "nacho",
    "margar", "pretzel", "sausag", "salade", "salted", "salee", "pickle",
)
# Cụm phủ định: các từ thuộc cụm này không được tính khi khớp từ khoá mặn ("cơm, không muối", "unsalted", "low sodium").
_SALT_NEGATIONS = (
    "không muối", "ít muối", "giảm muối", "không mặn", "ít mặn", "nhạt",
    "unsalted", "no salt", "no added salt", "no salt added", "without salt", "without added salt",
    "low sodium", "reduced sodium", "less sodium", "sodium free", "low salt", "less salt", "salt free",
    "cottage cheese", "cream cheese", "ricotta", "mascarpone", "no cheese",
)
_WHOLE_LOW_SODIUM_CLAIMS = (
    "không muối", "ít muối", "giảm muối", "không mặn", "ít mặn", "nhạt",
    "unsalted", "no salt", "no added salt", "no salt added", "without salt", "without added salt",
    "low sodium", "reduced sodium", "less sodium", "sodium free", "low salt", "less salt", "salt free",
)


def _is_salty_food(food_name: str) -> bool:
    """Tên món có từ khoá mặn nằm NGOÀI các cụm phủ định (chỉ theo tên món, không biết lượng muối thật)."""
    tokens = _vn_tokens(food_name)
    negated: set[int] = set()
    for neg in _SALT_NEGATIONS:
        neg_tokens = _vn_tokens(neg)
        n = len(neg_tokens)
        for i in range(len(tokens) - n + 1):
            if tokens[i:i + n] == neg_tokens:
                negated.update(range(i, i + n))
    for kw in _SALTY_PROCESSED_HINTS:
        kw_tokens = _vn_tokens(kw)
        n = len(kw_tokens)
        for i in range(len(tokens) - n + 1):
            if tokens[i:i + n] == kw_tokens and not negated.intersection(range(i, i + n)):
                return True

    # Kiểm tra cụm tuyên bố ít/không muối trên toàn món: chỉ cảnh báo nếu vẫn còn phụ gia mặn rõ rệt đi kèm (vd. chấm mắm).
    has_low_salt_claim = any(_find_seq(tokens, _vn_tokens(c), _exact) >= 0 for c in _WHOLE_LOW_SODIUM_CLAIMS)
    if has_low_salt_claim:
        return False

    unnegated_plain = [_strip_vn(tokens[i]) for i in range(len(tokens)) if i not in negated]
    if not unnegated_plain:
        return False
    plain_joined = " " + " ".join(unnegated_plain) + " "
    if any((" " + kw + " ") in plain_joined for kw in _SALTY_PLAIN_EXACT):
        return True
    return any(stem in t for t in unnegated_plain for stem in _SALTY_PLAIN_INFIXES)


def dietary_allergen_warnings(dietary_restrictions: str | None, food_names: Iterable[str]) -> list[dict]:
    """Đối chiếu tên món đã ghi với điều người dùng khai kiêng / dị ứng (chỉ theo tên món, xem ghi chú ở trên).

    Trả [] hoặc một cảnh báo `allergy_conflict` liệt kê tối đa 3 món, mỗi món kèm từ đã khớp và điều người dùng khai.
    """
    restriction_text = (dietary_restrictions or "").strip()
    if not restriction_text:
        return []
    foods = [f.strip() for f in food_names if f and f.strip()]
    if not foods:
        return []

    declared_tokens = _vn_tokens(restriction_text)
    # Nhóm được kích hoạt: (nhãn nhóm, từ khoá phía món, chữ người dùng đã gõ để hiển thị)
    active: list[tuple[str, tuple[str, ...], str]] = []
    for label, declared_kws, food_kws in _ALLERGEN_GROUPS:
        for kw in declared_kws:
            kw_tokens = _vn_tokens(kw)
            pos = _find_seq(declared_tokens, kw_tokens, _declared_word_matches)
            if pos >= 0:
                active.append((label, food_kws, " ".join(declared_tokens[pos:pos + len(kw_tokens)])))
                break

    active_declared_seqs = {_vn_tokens(declared_shown)[0] if len(_vn_tokens(declared_shown)) == 1 else declared_shown: label
                            for label, _, declared_shown in active}
    # Cụm người dùng tự gõ (tách theo , ; / xuống dòng), bỏ từ đệm.
    custom: list[tuple[list[str], bool]] = []  # (các từ, có dấu hay không)
    for raw_part in re.split(r"[,;/\n]+", restriction_text):
        tokens = [t for t in _vn_tokens(raw_part) if _strip_vn(t) not in _IGNORE_CUSTOM_WORDS]
        if not tokens:
            continue
        marked = any(_has_marks(t) for t in tokens)
        if not marked and len(" ".join(tokens)) <= _SHORT_PLAIN_PHRASE_MAX:
            continue  # chỉ dùng để tìm nhóm (đã xét ở trên)
        # Nếu cụm tự gõ trùng đúng với từ đã kích hoạt nhóm chuẩn, không đối chiếu lại ở custom để giữ _GROUP_FOOD_NEGATIONS
        if " ".join(tokens) in active_declared_seqs:
            continue
        custom.append((tokens, marked))

    hits: list[tuple[str, str, str]] = []  # (tên món, từ đã khớp trong tên món, điều người dùng khai)
    for food_name in dict.fromkeys(foods):
        food_tokens = _vn_tokens(food_name)
        hit: tuple[str, str] | None = None
        for label, food_kws, declared_shown in active:
            if any(_find_seq(food_tokens, _vn_tokens(wn), _exact) >= 0 for wn in _WHOLE_FOOD_NEGATIONS.get(label, ())):
                continue
            negated: set[int] = set()
            for neg in _GROUP_FOOD_NEGATIONS.get(label, ()):
                neg_tokens = _vn_tokens(neg)
                n_len = len(neg_tokens)
                for i in range(len(food_tokens) - n_len + 1):
                    if food_tokens[i:i + n_len] == neg_tokens:
                        negated.update(range(i, i + n_len))
            for fk in food_kws:
                fk_tokens = _vn_tokens(fk)
                pos = _find_seq(food_tokens, fk_tokens, _exact)
                while pos >= 0 and negated.intersection(range(pos, pos + len(fk_tokens))):
                    sub = _find_seq(food_tokens[pos + 1:], fk_tokens, _exact)
                    pos = (pos + 1 + sub) if sub >= 0 else -1
                if pos >= 0:
                    hit = (" ".join(food_tokens[pos:pos + len(fk_tokens)]), declared_shown)
                    break
            if hit is None and label in _ALLERGEN_STEMS:
                unnegated_pairs = [(i, _strip_vn(t)) for i, t in enumerate(food_tokens) if i not in negated]
                if unnegated_pairs:
                    infixes, exact_plain = _ALLERGEN_STEMS[label]
                    plain_words = [pw for _, pw in unnegated_pairs]
                    plain_joined = " " + " ".join(plain_words) + " "
                    matched_tok: str | None = None
                    for ex_w in exact_plain:
                        if ex_w in plain_words:
                            idx = next(i for i, pw in unnegated_pairs if pw == ex_w)
                            matched_tok = food_tokens[idx]
                            break
                    if matched_tok is None:
                        for inf in infixes:
                            if inf in plain_joined:
                                idx = next((i for i, pw in unnegated_pairs if inf in pw), unnegated_pairs[0][0])
                                matched_tok = food_tokens[idx]
                                break
                    if matched_tok is not None:
                        hit = (matched_tok, declared_shown)
            if hit:
                break
        if hit is None:
            plain_food = [_strip_vn(t) for t in food_tokens]
            for tokens, marked in custom:
                hay = food_tokens if marked else plain_food
                pos = _find_seq(hay, tokens, _exact)
                if pos >= 0:
                    hit = (" ".join(food_tokens[pos:pos + len(tokens)]), " ".join(tokens))
                    break
        if hit:
            hits.append((food_name, *hit))

    if not hits:
        return []
    parts = [f'món "{food}" có từ "{word}" trùng với điều bạn khai: {declared}' for food, word, declared in hits[:3]]
    listed = "; ".join(parts)
    more = f" (và {len(hits) - 3} món khác)" if len(hits) > 3 else ""
    return [
        {
            "id": "allergy_conflict",
            "domain": "nutrition",
            "codes": ["dietary_restriction"],
            "message": (
                f"{listed[0].upper()}{listed[1:]}{more}. Cảnh báo này chỉ dựa trên tên món và chỉ để tham khảo; "
                "hãy xem thành phần thực tế của món"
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
            if f and f.strip() and _is_salty_food(f)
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
