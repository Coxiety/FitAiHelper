"""Từ đồng nghĩa / biến thể chính tả và từ mơ hồ cho tra cứu thực phẩm.

Tách khỏi dữ liệu nguồn: KHÔNG đổi tên trong bảng foods; chỉ mở rộng truy vấn. Mọi thay đổi ở
đây cần được duyệt (xem test_foods_aliases.py). Các cặp/từ mới chỉ đề xuất, chưa áp dụng.

- SYNONYMS: so trên chuỗi đã chuẩn hoá (không dấu), khớp NGUYÊN CỤM từ liên tiếp trong truy vấn.
  bidirectional=True: biến thể chính tả dùng được cả hai chiều (mì ↔ mỳ).
- Quy tắc thêm cặp: tên đích phải có trong bảng và tên nguồn không phải một mục riêng (có test).
- COOKED_DISHES: món ĐÃ NẤU mà bảng chỉ có nguyên liệu SỐNG (xôi, cháo → gạo). Trả số liệu nguyên liệu
  sống, ghi rõ không dùng thay cho món đã nấu, không quy đổi.
- FOOD_ALIASES: từ khoá đã duyệt (vd. "ức gà", "cơm") trỏ thẳng tới các mục (có thể nhiều nguồn,
  nhiều trạng thái), coi là khớp đúng.
- AMBIGUOUS: so với TOÀN BỘ truy vấn, viết thường, CÒN DẤU ("bơ" ≠ "bò"). Truy vấn không dấu chỉ
  khớp khi người dùng gõ đúng chuỗi không dấu đó ("bo"). Mỗi nghĩa trỏ tới mục theo (nguồn, tham
  chiếu) — ổn định qua các lần nạp — hoặc tới một cụm cần tìm tiếp (nhiều mục).
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from services.foods.normalize import normalize_search
from services.foods.sources import USDA_SR, VN2007
from services.foods.usda import USDA_SELECTION


@dataclass(frozen=True)
class Synonym:
    source: str           # cách người dùng hay gõ
    target: str           # cách viết trong nguồn
    bidirectional: bool = False

    def pairs(self) -> list[tuple[tuple[str, ...], tuple[str, ...], str, tuple[str, ...]]]:
        """(token nguồn, token đích, mô tả còn dấu, các từ đích CÒN DẤU bắt buộc có trong tên)."""
        a, b = tuple(normalize_search(self.source).split()), tuple(normalize_search(self.target).split())
        a_acc, b_acc = tuple(ambiguity_key(self.source).split()), tuple(ambiguity_key(self.target).split())
        forward = (a, b, f"{self.source} → {self.target}", b_acc)
        return [forward, (b, a, f"{self.target} → {self.source}", a_acc)] if self.bidirectional else [forward]


SYNONYMS: tuple[Synonym, ...] = (
    Synonym("heo", "lợn"),
    Synonym("đậu hũ", "đậu phụ"),                 # theo cụm: "hũ" đơn lẻ dễ nhầm ("hủ tiếu")
    Synonym("mì", "mỳ", bidirectional=True),
    Synonym("bánh mì", "bánh mỳ"),
    Synonym("ô liu", "oliu", bidirectional=True),
    # Duyệt đợt 2 (5d-1)
    Synonym("đậu phộng", "lạc"),
    Synonym("hạt mè", "vừng"),
    Synonym("bắp cải", "cải bắp"),
    Synonym("khóm", "dứa"),
    Synonym("trái thơm", "dứa"),
    Synonym("khổ qua", "mướp đắng"),
    Synonym("ngò rí", "rau mùi"),
    Synonym("cá lóc", "cá quả"),
    Synonym("dưa leo", "dưa chuột"),
    Synonym("bông cải trắng", "súp lơ trắng"),
    Synonym("nấm đông cô", "nấm hương"),
    Synonym("khoai mì", "sắn"),
    Synonym("hột gà", "trứng gà"),
    Synonym("hột vịt", "trứng vịt"),
    Synonym("quýt", "quít", bidirectional=True),
    Synonym("trái", "quả"),
    Synonym("bí đỏ", "bí ngô"),                    # chỉ khi bảng không có mục "Bí đỏ" riêng (có test)
    # G7: cách gọi miền Nam của giò lụa (VN 7069)
    Synonym("chả lụa", "giò lụa"),
)


FoodRef = tuple[str, str]          # (mã nguồn, tham chiếu trong nguồn: mã số VN2007 / fdc_id USDA)


def vn(*codes: int) -> tuple[FoodRef, ...]:
    return tuple((VN2007, str(c)) for c in codes)


def usda(*fdc_ids: int) -> tuple[FoodRef, ...]:
    return tuple((USDA_SR, str(f)) for f in fdc_ids)


@dataclass(frozen=True)
class Meaning:
    label: str
    refs: tuple[FoodRef, ...] = ()   # mục cụ thể (nguồn, tham chiếu)
    search: str | None = None        # hoặc: cụm cần tìm tiếp khi có nhiều mục


_AVOCADO = Meaning("quả bơ", refs=vn(5042, 5041))           # Quả bơ vỏ xanh, Quả bơ vỏ tím
_BUTTER = Meaning("bơ động vật (butter)", refs=vn(6001))    # Bơ
_SHRIMP = Meaning("tôm sống/khô — VN 2007 (chọn loại)", refs=vn(8051, 8052, 8053))   # Tôm biển, đồng, khô
_SHRIMP_COOKED = Meaning("tôm nấu chín — USDA (dữ liệu thực phẩm Mỹ)", refs=usda(171971))
_BANANA = Meaning("chuối (chưa có mục chung, chọn loại)",
                  refs=vn(5007, 5006, 4019, 5005, 11001))    # tiêu, tây, xanh, khô, nước đường

AMBIGUOUS: dict[str, tuple[Meaning, ...]] = {
    "bơ": (_AVOCADO, _BUTTER),
    "bo": (_AVOCADO, _BUTTER, Meaning("thịt bò", search="thịt bò")),
    "tôm": (_SHRIMP, _SHRIMP_COOKED),
    "tom": (_SHRIMP, _SHRIMP_COOKED),
    "chuối": (_BANANA,),
    "chuoi": (_BANANA,),
    # Duyệt đợt 2 (5d-1) — chỉ dạng còn dấu (dạng không dấu trùng từ khác: "me", "dua" ≈ dừa...)
    "bắp": (Meaning("ngô (bắp ngô)", refs=vn(1007)),
            Meaning("cải bắp (bắp cải)", refs=vn(4010, 4011, 4012)),
            Meaning("thịt bắp (bắp trâu)", refs=vn(7024))),
    "mè": (Meaning("vừng (mè), dầu mè", refs=vn(3020, 6012)),
           Meaning("cá mè", refs=vn(8014))),
    "thơm": (Meaning("rau thơm", refs=vn(4094)),
             Meaning("dứa (trái thơm)", search="dứa")),
    "mãng cầu": (Meaning("na (mãng cầu ta)", refs=vn(5034)),
                 Meaning("mãng cầu xiêm", refs=vn(5025))),
    "táo": (Meaning("táo tây (apple)", refs=vn(5051)),
            Meaning("táo ta (táo tàu, jujube)", refs=vn(5050))),
    "hồng": (Meaning("quả hồng (persimmon)", refs=vn(5020, 5021)),
             Meaning("hồng xiêm (sapodilla)", refs=vn(5022)),
             Meaning("hồng bì (wampee)", refs=vn(5019))),
    "dưa": (Meaning("dưa ăn quả (dưa hấu, dưa lê...)", refs=vn(5011, 5013, 5010, 5012)),
            Meaning("dưa chuột, dưa gang", refs=vn(4027, 4028)),
            Meaning("dưa muối (dưa chua)", refs=vn(4111, 4112, 4113, 4114, 4115))),
    # 5d-2: "com" không dấu = cơm hoặc cốm → hỏi lại
    "com": (Meaning("cơm (gạo trắng nấu chín — USDA)", refs=usda(169757)),
            Meaning("cốm", refs=vn(1021))),
}


@dataclass(frozen=True)
class CookedDish:
    label: str                 # món đã nấu
    raw_label: str             # nguyên liệu sống có trong bảng
    refs: tuple[FoodRef, ...]


_RICE = vn(1004, 1003)           # Gạo tẻ máy, Gạo tẻ giã
_STICKY_RICE = vn(1001, 1002)    # Gạo nếp cái, Gạo nếp máy
# 5d-2: "cơm" đã có gạo trắng nấu chín (USDA) → chuyển sang FOOD_ALIASES; xôi, cháo vẫn chỉ có dạng sống
# G8: "xôi" đã có gạo nếp nấu chín (USDA 169711) → chuyển sang FOOD_ALIASES; cháo vẫn chỉ có dạng sống
COOKED_DISHES: dict[str, CookedDish] = {
    "cháo": CookedDish("cháo", "gạo tẻ", _RICE),       # không nhận "chao" (trùng "chao dầu")
}
# Từ chỉ màu được bỏ khi so món đã nấu ("xôi trắng" = "xôi") và khi tạo gợi ý (nếu còn từ khác)
COLOR_WORDS = {"trắng", "xanh", "đỏ", "vàng", "đen", "tím"}
COLOR_TOKENS = {normalize_search(w) for w in COLOR_WORDS}       # dạng không dấu: trang, xanh, do...


@dataclass(frozen=True)
class Alias:
    refs: tuple[FoodRef, ...]
    note: str | None = None


_RICE_NOTE = ("Gạo trắng nấu chín theo dữ liệu Mỹ (USDA); tỷ lệ nước khi nấu có thể khác cơm Việt, "
              "nên số liệu chỉ gần đúng cho cơm nấu ở Việt Nam.")
_YOGURT_NOTE = "Nguồn ghi 'plain' (không hương vị); không ghi rõ có thêm đường hay không."
# Từ khoá đã duyệt (5d-2): TOÀN BỘ truy vấn (viết thường, còn dấu) trỏ tới các mục, được coi là khớp
# đúng (có trích nguồn). Nhiều trạng thái (sống, chín) / nhiều nguồn → trả tất cả, không tự chọn.
FOOD_ALIASES: dict[str, Alias] = {
    "ức gà": Alias(usda(171077, 171477)),
    "uc ga": Alias(usda(171077, 171477)),
    "đùi gà": Alias(usda(172388)),
    "thăn bò": Alias(usda(171812, 171811)),
    "thịt bò thăn": Alias(usda(171812, 171811)),
    "cá hồi": Alias(vn(8011) + usda(175167, 175168)),
    "ca hoi": Alias(vn(8011) + usda(175167, 175168)),
    "cá ngừ hộp": Alias(usda(171986)),
    "cá ngừ đóng hộp": Alias(usda(171986)),
    "tôm chín": Alias(usda(171971)),
    "tôm luộc": Alias(usda(171971)),
    "trứng luộc": Alias(usda(173424)),
    "trứng gà luộc": Alias(usda(173424)),
    "sữa chua không đường": Alias(usda(171284), _YOGURT_NOTE),
    "sữa chua plain": Alias(usda(171284), _YOGURT_NOTE),
    "cơm": Alias(usda(169757), _RICE_NOTE),
    "cơm trắng": Alias(usda(169757), _RICE_NOTE),
    "com trang": Alias(usda(169757), _RICE_NOTE),
    "gạo lứt": Alias(vn(1005) + usda(169704)),
    "yến mạch": Alias(usda(173904, 173905)),
    "yen mach": Alias(usda(173904, 173905)),
    "mì ý": Alias(usda(168928)),
    "mì ống": Alias(usda(168928)),
    "pasta": Alias(usda(168928)),
    "khoai tây luộc": Alias(usda(170440)),
    "bông cải xanh": Alias(usda(170379, 169967)),
    "bong cai xanh": Alias(usda(170379, 169967)),
    "hạnh nhân": Alias(usda(170567)),
    "hanh nhan": Alias(usda(170567)),
    # G7: "bì" trong bữa ăn (cơm tấm bì, bì cuốn) là bì lợn; trước đây ra cả "Hồng bì", "Bí ngô"
    "bì": Alias(vn(7031)),
}

# G8: từ khoá cho các mục USDA đã nấu (bảng duyệt usda_de_xuat_bo_sung.csv). Không gán món kho, ram, lúc lắc,
# xào, canh... vào mục om/luộc (thiếu đường, nước mắm, dầu → số thấp hơn thực tế); không gán từ chỉ nguyên liệu
# ("thịt băm", "bắp bò") vào dạng đã nấu.
_VIT_LUOC_NOTE = "Số liệu USDA của thịt vịt bỏ da QUAY; dùng gần đúng cho vịt luộc."
_COOKED_KEYWORDS: tuple[tuple[int, tuple[str, ...]], ...] = (
    (167851, ("thịt lợn nướng", "thịt heo nướng", "nạc nọng nướng", "thịt nướng")),
    (167827, ("sườn nướng", "cốt lết nướng", "sườn cơm tấm", "sườn heo nướng")),
    (168292, ("sườn chiên", "sườn rán", "cốt lết chiên", "cốt lết rán")),
    (167826, ("sườn om", "cốt lết om")),
    (169178, ("sườn non nướng", "sườn non quay")),
    (167854, ("sườn non hầm", "sườn non om")),
    (168297, ("thịt lợn chín", "thịt heo chín", "thịt luộc", "thịt heo luộc", "thịt lợn luộc")),
    (167903, ("thịt lợn xay chín", "thịt heo xay chín", "thịt băm xào")),
    (167904, ("thăn heo nướng", "thăn lợn nướng", "thịt thăn nướng")),
    (168290, ("chân giò luộc", "giò heo luộc", "móng giò luộc")),
    (167856, ("lòng luộc", "lòng heo luộc", "lòng lợn luộc", "ruột non luộc", "ruột già luộc")),
    (168323, ("dạ dày luộc", "dạ dày lợn luộc", "bao tử heo luộc")),
    (167863, ("gan lợn chín", "gan heo chín")),
    (174034, ("bò băm xào", "thịt bò xay chín")),
    (168718, ("bò nướng", "thịt bò nướng")),
    (169494, ("bò hầm", "bò om")),
    (169488, ("nạm chín", "gầu chín", "nạm bò chín", "gầu bò chín")),
    (169442, ("bắp bò luộc", "bắp bò chín")),
    (174769, ("sách bò luộc", "lá sách luộc")),
    (171450, ("gà nướng", "gà quay", "thịt gà nướng", "gà nướng cả da")),
    (171051, ("gà luộc", "thịt gà luộc", "gà hầm", "gà xé")),
    (171449, ("gà chiên", "thịt gà chiên")),
    (172409, ("vịt quay", "vịt nướng", "thịt vịt quay")),
    (172411, ("thịt vịt chín",)),
    (175177, ("cá rô phi chín", "cá rô phi nướng", "cá diêu hồng chín")),
    (175166, ("cá tra chín", "cá basa chín", "cá tra nướng")),
    (174185, ("cá chép chín", "cá chép nướng")),
    (171994, ("cá nục chín", "cá bạc má chín")),
    (172005, ("cá ngừ chín", "cá ngừ áp chảo")),
    (174205, ("cua luộc", "cua hấp", "ghẹ luộc", "ghẹ hấp")),
    (171975, ("nghêu hấp", "ngao hấp", "nghêu luộc", "ngao luộc")),
    (173423, ("trứng chiên", "trứng rán", "trứng ốp la", "trứng ốp", "hột gà ốp la")),
    (172185, ("trứng tráng", "trứng chiên tráng")),
    (172187, ("trứng bác", "trứng khuấy")),
    (172451, ("đậu phụ chiên", "đậu phụ rán", "đậu hũ chiên", "tàu hũ chiên")),
    (169711, ("xôi", "xoi", "xôi trắng", "cơm nếp", "gạo nếp chín")),
    (168926, ("mì trứng luộc",)),
    (168484, ("khoai lang luộc", "khoai lang hấp")),
    (168486, ("khoai môn luộc", "khoai môn chín", "khoai sọ luộc")),
    (169976, ("bắp cải luộc", "cải bắp luộc")),
    (170391, ("cải thìa luộc", "cải chíp luộc", "cải trắng luộc")),
    (169980, ("cải thảo luộc", "cải thảo chín")),
    (169257, ("cải xanh luộc", "cải bẹ xanh luộc", "cải canh luộc")),
    (170394, ("cà rốt luộc", "cà rốt chín")),
    (169138, ("giá xào", "giá đỗ xào")),
    (168449, ("bí đỏ luộc", "bí ngô luộc")),
    (169141, ("đậu que luộc", "đậu cô ve luộc")),
    (169229, ("cà tím luộc", "cà tím chín")),
    (169233, ("bầu luộc",)),
    (168415, ("mướp luộc",)),
    (170403, ("su su luộc",)),
    (168425, ("su hào luộc",)),
    (169211, ("măng luộc", "măng tre luộc")),
    (168437, ("nấm hương chín", "nấm đông cô chín")),
    (169304, ("rau lang luộc", "rau lang hấp", "rau khoai lang luộc")),
    (168447, ("rau bí luộc", "ngọn bí luộc")),
    (169261, ("đậu bắp luộc",)),
    (174529, ("dầu hào", "sốt dầu hào")),
    (172886, ("tương đen", "tương hoisin")),
    (172237, ("giấm", "giấm trắng", "giấm ăn")),
)
for _fdc, _keys in _COOKED_KEYWORDS:
    for _key in _keys:
        assert _key not in FOOD_ALIASES, _key
        FOOD_ALIASES[_key] = Alias(usda(_fdc))
FOOD_ALIASES["vịt luộc"] = Alias(usda(172411), _VIT_LUOC_NOTE)
# Phần ăn kèm (G14), dùng chung cho tìm thực phẩm, agent và quét ảnh: đúng mục, không gần đúng.
# "đồ chua", "mỡ hành" KHÔNG đặt ở đây (chỉ gần đúng) — chỉ quét ảnh dùng: meal_vision.SIDE_ITEMS.
for _key, _ref in (("hành lá", vn(4038)), ("hành hoa", vn(4038)), ("dầu ăn", vn(6002))):
    assert _key not in FOOD_ALIASES, _key
    FOOD_ALIASES[_key] = Alias(_ref)
# Món kho chưa có số liệu (cần cả đường, nước mắm): KHÔNG có từ khoá nào ở đây — xem data/foods/README.md
NOT_MAPPED_KHO = ("thịt kho", "bò kho", "cá kho", "cá ngừ kho", "thịt kho trứng")

# Tên mong đợi của từng tham chiếu (test đối chiếu trực tiếp với DB)
_VN_NAMES: dict[int, str] = {
    5042: "Quả bơ vỏ xanh", 5041: "Quả bơ vỏ tím", 6001: "Bơ",
    8051: "Tôm biển", 8052: "Tôm đồng", 8053: "Tôm khô",
    5007: "Chuối tiêu", 5006: "Chuối tây", 4019: "Chuối xanh", 5005: "Chuối khô", 11001: "Chuối nước đường",
    1007: "Ngô bắp tươi", 4010: "Cải bắp", 4011: "Cải bắp đỏ", 4012: "Cải bắp khô", 7024: "Thịt trâu bắp",
    3020: "Vừng (đen, trắng)", 6012: "Dầu mè", 8014: "Cá mè", 4094: "Rau thơm",
    5034: "Na", 5025: "Mãng cầu xiêm", 5051: "Táo tây", 5050: "Táo ta",
    5020: "Hồng đỏ", 5021: "Hồng ngâm", 5022: "Hồng xiêm", 5019: "Hồng bì",
    5011: "Dưa hấu", 5013: "Dưa lê", 5010: "Dưa bở", 5012: "Dưa hồng", 4027: "Dưa chuột", 4028: "Dưa gang",
    4111: "Dưa cải bắp", 4112: "Dưa cải bẹ", 4113: "Dưa cải sen", 4114: "Dưa chuột muối",
    4115: "Dưa giá (đậu xanh)",
    1004: "Gạo tẻ máy", 1003: "Gạo tẻ giã", 1001: "Gạo nếp cái", 1002: "Gạo nếp máy (Loại thường)",
    1021: "Cốm", 8011: "Cá hồi", 1005: "Gạo lứt", 7031: "Bì lợn",
    4038: "Hành lá (hành hoa)", 6002: "Dầu thảo mộc (Lạc, vừng, cám...)", 4021: "Củ cải trắng",
}
EXPECTED_NAMES: dict[FoodRef, str] = {
    **{(VN2007, str(c)): n for c, n in _VN_NAMES.items()},
    **{(USDA_SR, str(p.fdc_id)): p.name_vi for p in USDA_SELECTION},
}


def ambiguity_key(query: str) -> str:
    """Viết thường, giữ dấu (NFC), gộp khoảng trắng."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", query).strip().lower())


def find_ambiguous(query: str) -> tuple[str, tuple[Meaning, ...]] | None:
    key = ambiguity_key(query)
    return (key, AMBIGUOUS[key]) if key in AMBIGUOUS else None


def find_alias(query: str) -> tuple[str, Alias] | None:
    key = ambiguity_key(query)
    return (key, FOOD_ALIASES[key]) if key in FOOD_ALIASES else None


def find_cooked_dish(query: str) -> CookedDish | None:
    """Truy vấn đúng bằng một món đã nấu (bỏ từ chỉ màu): "cơm", "cơm trắng", "xôi"..."""
    words = [w for w in ambiguity_key(query).split() if w not in COLOR_WORDS and w not in COLOR_TOKENS]
    return COOKED_DISHES.get(" ".join(words)) if words else None


def expand(tokens: list[str]) -> list[tuple[list[str], str, tuple[str, ...]]]:
    """Các truy vấn mở rộng (token đã chuẩn hoá) kèm mô tả "nguồn → đích" và các từ đích còn dấu
    (kết quả phải chứa đúng các từ này: "sắn" không được khớp "sấn")."""
    out: list[tuple[list[str], str, tuple[str, ...]]] = []
    seen = {tuple(tokens)}
    # Cụm dài (cụ thể) trước: "bánh mì → bánh mỳ" thắng "mì → mỳ" khi cho cùng truy vấn mở rộng
    pairs = sorted((p for syn in SYNONYMS for p in syn.pairs()), key=lambda p: -len(p[0]))
    for src, dst, label, required in pairs:
        n = len(src)
        for i in range(len(tokens) - n + 1):
            if tuple(tokens[i:i + n]) == src:
                alt = tokens[:i] + list(dst) + tokens[i + n:]
                if tuple(alt) not in seen:
                    seen.add(tuple(alt))
                    out.append((alt, label, required))
    return out


# Thuật ngữ tiếng Việt chưa có trong VN2007 (hoặc cần mở rộng) → từ khoá tiếng Anh USDA SR Legacy.
# Dùng dạng token không dấu để khớp cả truy vấn có dấu và không dấu.
VI_EN_PHRASES: dict[tuple[str, ...], tuple[tuple[str, ...], str]] = {
    ("tom", "hum"): (("lobster",), "tôm hùm → lobster"),
    ("bao", "ngu"): (("abalone",), "bào ngư → abalone"),
    ("so", "diep"): (("scallop",), "sò điệp → scallop"),
    ("bach", "tuoc"): (("octopus",), "bạch tuộc → octopus"),
    ("ca", "tuyet"): (("cod",), "cá tuyết → cod"),
    ("ca", "trich"): (("herring",), "cá trích → herring"),
    ("ca", "tam"): (("sturgeon",), "cá tầm → sturgeon"),
    ("viet", "quat"): (("blueberries",), "việt quất → blueberries"),
    ("mam", "xoi"): (("raspberries",), "mâm xôi → raspberries"),
    ("dau", "tay"): (("strawberries",), "dâu tây → strawberries"),
    ("bo", "dau", "phong"): (("peanut", "butter"), "bơ đậu phộng → peanut butter"),
    ("bo", "hanh", "nhan"): (("almond", "butter"), "bơ hạnh nhân → almond butter"),
    ("hat", "chia"): (("chia", "seeds"), "hạt chia → chia seeds"),
    ("diem", "mach"): (("quinoa",), "diêm mạch → quinoa"),
    ("mang", "tay"): (("asparagus",), "măng tây → asparagus"),
    ("cai", "xoan"): (("kale",), "cải xoăn → kale"),
    ("cai", "bo", "xoi"): (("spinach",), "cải bó xôi → spinach"),
    ("atiso",): (("artichoke",), "atiso → artichoke"),
    ("pho", "mai"): (("cheese",), "phô mai → cheese"),
    ("thit", "cuu"): (("lamb",), "thịt cừu → lamb"),
    ("uc", "vit"): (("duck", "breast"), "ức vịt → duck breast"),
    ("dau", "ga"): (("chickpeas",), "đậu gà → chickpeas"),
    ("dau", "lang"): (("lentils",), "đậu lăng → lentils"),
    ("hat", "oc", "cho"): (("walnuts",), "hạt óc chó → walnuts"),
    ("hat", "de", "cuoi"): (("pistachio",), "hạt dẻ cười → pistachio"),
    ("hat", "mac", "ca"): (("macadamia",), "hạt mắc ca → macadamia"),
    ("sua", "hanh", "nhan"): (("almond", "milk"), "sữa hạnh nhân → almond milk"),
    ("sua", "yen", "mach"): (("oat", "milk"), "sữa yến mạch → oat milk"),
}

_VI_EN_MODIFIERS: dict[str, str] = {
    "hap": "cooked",
    "luoc": "cooked",
    "nuong": "cooked",
    "ran": "cooked",
    "chien": "cooked",
    "xao": "cooked",
    "chin": "cooked",
    "nau": "cooked",
    "da": "",
    "song": "raw",
    "tuoi": "raw",
    "kho": "dried",
    "say": "dried",
}

COOKING_MODIFIER_TOKENS: frozenset[str] = frozenset(_VI_EN_MODIFIERS)


def split_vi_en_modifiers(query: str) -> tuple[str, list[str]]:
    """Tách từ chỉ cách chế biến/trạng thái khỏi truy vấn tiếng Việt và map sang từ khoá tiếng Anh (USDA)."""
    words = [w for w in re.sub(r"[^\w\s]", " ", query, flags=re.UNICODE).split() if w]
    core: list[str] = []
    mods: list[str] = []
    for w in words:
        norm = normalize_search(w)
        if norm in _VI_EN_MODIFIERS:
            mapped = _VI_EN_MODIFIERS[norm]
            if mapped and mapped not in mods:
                mods.append(mapped)
        else:
            core.append(w)
    return " ".join(core), mods

# Cụm thành ngữ tiếng Anh dễ bị NMT dịch sát nghĩa → chuẩn hoá về tên Việt trong VN2007
EN_VI_PHRASES: dict[tuple[str, ...], tuple[tuple[str, ...], str]] = {
    ("water", "spinach"): (("rau", "muong"), "water spinach → rau muống"),
    ("morning", "glory"): (("rau", "muong"), "morning glory → rau muống"),
    ("sweet", "potato"): (("khoai", "lang"), "sweet potato → khoai lang"),
    ("pork", "belly"): (("thit", "lon", "ba", "chi"), "pork belly → thịt lợn ba chỉ"),
    ("beef", "noodle", "soup"): (("pho", "bo"), "beef noodle soup → phở bò"),
}

_EN_VI_MODIFIERS: dict[str, str] = {
    "cooked": "chin",
    "boiled": "luoc",
    "steamed": "hap",
    "grilled": "nuong",
    "roasted": "nuong",
    "fried": "ran",
    "raw": "song",
    "fresh": "tuoi",
    "dried": "kho",
}


def _expand_phrase_table(
    tokens: list[str],
    table: dict[tuple[str, ...], tuple[tuple[str, ...], str]],
    modifiers: dict[str, str],
) -> list[tuple[list[str], str]]:
    out: list[tuple[list[str], str]] = []
    seen = {tuple(tokens)}
    for src, (dst, label) in sorted(table.items(), key=lambda kv: -len(kv[0])):
        n = len(src)
        for i in range(len(tokens) - n + 1):
            if tuple(tokens[i:i + n]) == src:
                rest = [m for t in tokens[:i] if (m := modifiers.get(t, t))] + list(dst) + [
                    m for t in tokens[i + n:] if (m := modifiers.get(t, t))
                ]
                # Khử trùng token modifier liên tiếp (vd. "hap chin" → "cooked")
                deduped = list(dict.fromkeys(rest))
                if tuple(deduped) not in seen:
                    seen.add(tuple(deduped))
                    out.append((deduped, label))
    return out


_VI_EN_LABELS = frozenset(label for _, label in VI_EN_PHRASES.values())


def is_vi_en_translation(matched_via: str | None) -> bool:
    """True khi mục khớp qua bảng dịch Việt–Anh hoặc NMT vi-en (đúng món trong USDA, chỉ khác ngôn ngữ)."""
    if not matched_via:
        return False
    return matched_via in _VI_EN_LABELS or matched_via.startswith("dịch NMT (vi-en")


def matched_target_phrases(tokens: list[str]) -> list[tuple[tuple[str, ...], str]]:
    """Trả về `(dst_tokens, label)` của mọi cụm trong bảng dịch / từ đồng nghĩa xuất hiện trong `tokens`."""
    out: list[tuple[tuple[str, ...], str]] = []
    seen: set[tuple[str, ...]] = set()
    for table in (VI_EN_PHRASES, EN_VI_PHRASES):
        for src, (dst, label) in sorted(table.items(), key=lambda kv: -len(kv[0])):
            n = len(src)
            if any(tuple(tokens[i:i + n]) == src for i in range(len(tokens) - n + 1)):
                if dst not in seen:
                    seen.add(dst)
                    out.append((dst, label))
    for src_toks, _, label, dst_acc in sorted((p for syn in SYNONYMS for p in syn.pairs()), key=lambda p: -len(p[0])):
        n = len(src_toks)
        if src_toks and any(tuple(tokens[i:i + n]) == src_toks for i in range(len(tokens) - n + 1)):
            if dst_acc not in seen:
                seen.add(dst_acc)
                out.append((dst_acc, label))
    return out


def expand_en(tokens: list[str]) -> list[tuple[list[str], str]]:
    """Dịch cụm tên thực phẩm Việt ↔ Anh đã duyệt kèm trạng thái nấu."""
    return _expand_phrase_table(tokens, VI_EN_PHRASES, _VI_EN_MODIFIERS) + _expand_phrase_table(
        tokens, EN_VI_PHRASES, _EN_VI_MODIFIERS
    )
