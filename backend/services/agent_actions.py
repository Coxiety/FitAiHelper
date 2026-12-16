"""Hành động GHI dữ liệu của agent chat: ghi một món vào nhật ký bữa ăn và ghi số đo cân nặng hôm nay.

Ý tưởng lấy từ Coxiety/FitAiHelper@d28bcc7 (Coxiety), backend/services/agent_actions.py; viết lại vì bản gốc có các
hành vi sai. Khác bản gốc:
- log_meal KHÔNG dùng resolve_best_food (tự chọn nghĩa đầu tiên / tự ghi số nguyên liệu sống). Chỉ ghi khi tìm ra
  ĐÚNG MỘT mục chắc chắn (trùng đúng tên hoặc từ khoá đã duyệt trỏ tới một mục); từ mơ hồ, nhiều mục, chỉ có gợi ý
  → trả các lựa chọn kèm food_ref để agent hỏi lại một câu, KHÔNG ghi. Món đã nấu mà bảng chỉ có nguyên liệu sống
  (RawOnlyFoodQuery), hoặc người dùng nói rõ đã nấu ("luộc", "nướng"...) mà mục tìm được không phải dạng nấu chín
  → KHÔNG ghi. Người dùng chọn một lựa chọn → agent gọi lại với food_ref → ghi đúng dòng đó.
- Không trả lỗi gốc ({exc}) cho mô hình: chỉ câu chung; log chỉ ghi tên lớp lỗi.
- log_body_metric không đè im lặng: hôm nay đã có số đo mà replace=False → trả giá trị cũ, KHÔNG ghi.
- Kiểm đầu vào ngay tại đây (số gam, bữa, cân nặng, vòng eo); meal_type lạ bị từ chối (bản gốc tự đổi thành "phu").
- Không tự commit: ghi trong SAVEPOINT; ChatService commit cùng tin nhắn của lượt chat.
- log_workout KHÔNG làm (chưa có bảng nhật ký tập tự do).
- Quy tắc chọn món nằm ở services/foods/resolve.py (lát G1, dùng chung với quét ảnh món ăn); file này chỉ đổi kết
  quả sang mã trạng thái và câu chữ trả cho agent.
- Kết quả kèm health_warnings (dinh dưỡng + chung cho bữa ăn; chung cho số đo) theo quy tắc 20 của prompt.

user_id luôn do server truyền (lấy từ JWT); hàm không nhận user_id từ mô hình. Không ghi tên món, số gam, cân nặng
hay bệnh lý vào log.
"""
from __future__ import annotations

import logging
import math
import re
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from models.body_metric import MAX_WAIST_CM, MAX_WEIGHT_KG, MIN_WAIST_CM, MIN_WEIGHT_KG, BodyMetric
from models.food import Food
from models.meal_log import MAX_MEAL_GRAMS, MealType
from models.profile import UserProfile
from services import meals as meal_service
from services import progress as progress_service
from services.foods.aliases import matched_target_phrases
from services.foods.lookup import (
    AmbiguousFoodQuery,
    FoodLookupError,
    FoodQueryError,
    RawOnlyFoodQuery,
    accent_words,
    search_foods,
)
from services.foods.normalize import normalize_search
from services.foods.preparation import PREPARATION_LABELS_VI, FoodPreparation
from services.foods.translator import translate_food_query
from services.foods.resolve import (
    MATCH,
    REASON_AMBIGUOUS,
    REASON_MULTIPLE,
    REASON_SUGGESTIONS_ONLY,
    food_by_source_ref,
    food_preparation,
    says_cooked,
)
from services.foods.resolve import NOT_FOUND as NOT_FOUND_SHARED
from services.foods.resolve import RAW_ONLY as RAW_ONLY_SHARED
from services.foods.resolve import resolve_food as resolve_shared
from services.foods.sources import ADMIN_MANUAL, ADMIN_REF_PREFIX, SHORT_LABELS, USDA_SR, VN2007, citation, source_code
from services.health_rules import contextual_meal_warnings, health_warnings
from services.meal_safety_ai import contextual_meal_warnings_with_ai

logger = logging.getLogger(__name__)

# ── Mã trạng thái trả cho agent ──────────────────────────────────────────────
WRITTEN = "DA_GHI"
ASK_AGAIN = "GHI_CAN_HOI_LAI"                 # mơ hồ / nhiều mục / chỉ có gợi ý: hỏi lại, chưa ghi
RAW_ONLY = "GHI_CHI_CO_NGUYEN_LIEU_SONG"      # món đã nấu mà chỉ có nguyên liệu sống: chưa ghi
NOT_FOUND = "GHI_KHONG_TIM_THAY"
INVALID = "GHI_LOI_THAM_SO"
METRIC_EXISTS = "SO_DO_DA_CO"                 # hôm nay đã có số đo: hỏi có thay không, chưa ghi
UNAVAILABLE = "GHI_KHONG_KHA_DUNG"

UNAVAILABLE_MEAL = ("Không ghi được bữa ăn lúc này. Người dùng có thể thử lại hoặc tự ghi ở trang Nhật ký ăn uống "
                    "(tab Ăn uống trên app).")
UNAVAILABLE_METRIC = ("Không ghi được số đo lúc này. Người dùng có thể thử lại hoặc tự ghi ở mục Ghi cân nặng trên "
                      "trang Tổng quan (màn Cân nặng trên app).")
EDIT_MEAL_HINT = "Sửa số gam, đổi bữa hoặc xoá ở trang Nhật ký ăn uống (tab Ăn uống trên app)."
EDIT_METRIC_HINT = "Sửa hoặc xoá ở mục Ghi cân nặng trên trang Tổng quan (màn Cân nặng trên app)."

MEAL_TYPE_LABELS = {MealType.SANG: "bữa sáng", MealType.TRUA: "bữa trưa", MealType.TOI: "bữa tối",
                    MealType.PHU: "bữa phụ"}
MAX_OPTIONS = 6
NUTRIENTS = ("energy_kcal", "protein_g", "fat_g", "carb_g", "fiber_g")

# food_ref = "<tiền tố nguồn>:<số>", vd. "VN:8011", "USDA:171477", "ADM:00744" (= source_ref "ADM-00744").
# Không dùng dạng "ADM-00744" / "fdc_id …" trong lựa chọn: lớp chống trích dẫn không nguồn ở giao diện coi đó là
# trích dẫn, mà lượt hỏi lại không có nguồn nào.
REF_PREFIX = {VN2007: "VN", USDA_SR: "USDA", ADMIN_MANUAL: "ADM"}
PREFIX_SOURCE = {v: k for k, v in REF_PREFIX.items()}
_REF_RE = re.compile(r"^(VN|USDA|ADM):(\d{1,12})$")


def vn_number(x: float) -> str:
    """68.5 → "68,5"; 150.0 → "150" (câu tóm tắt hiện trên giao diện)."""
    return f"{x:g}".replace(".", ",")


class AgentInputError(ValueError):
    """Tham số mô hình truyền vào không hợp lệ (câu lỗi an toàn để trả lại cho mô hình)."""


# ── Kiểm đầu vào ─────────────────────────────────────────────────────────────
def _number(value: Any, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise AgentInputError(f"{name} phải là số.")
    v = float(value)
    if not math.isfinite(v):
        raise AgentInputError(f"{name} phải là số hữu hạn.")
    return v


def check_grams(value: Any) -> float:
    g = _number(value, "grams")
    if not 0 < g <= MAX_MEAL_GRAMS:
        raise AgentInputError(f"grams phải lớn hơn 0 và không quá {MAX_MEAL_GRAMS}.")
    return round(g, 1)


def check_meal_type(value: Any) -> MealType:
    try:
        return MealType(str(value).strip().lower())
    except ValueError:
        raise AgentInputError("meal_type chỉ nhận 'sang', 'trua', 'toi' hoặc 'phu'.") from None


def check_weight(value: Any) -> float:
    w = _number(value, "weight_kg")
    if not MIN_WEIGHT_KG <= w <= MAX_WEIGHT_KG:
        raise AgentInputError(f"weight_kg phải từ {MIN_WEIGHT_KG} đến {MAX_WEIGHT_KG}.")
    return round(w, 2)


def check_waist(value: Any) -> float | None:
    if value is None:
        return None
    w = _number(value, "waist_cm")
    if not MIN_WAIST_CM <= w <= MAX_WAIST_CM:
        raise AgentInputError(f"waist_cm phải từ {MIN_WAIST_CM} đến {MAX_WAIST_CM}.")
    return round(w, 1)


def parse_food_ref(value: Any) -> tuple[str, str]:
    m = _REF_RE.fullmatch(str(value).strip()) if isinstance(value, str) else None
    if not m:
        raise AgentInputError("food_ref phải có dạng 'VN:<số>', 'USDA:<số>' hoặc 'ADM:<số>' như trong lựa chọn.")
    code = PREFIX_SOURCE[m[1]]
    return code, f"{ADMIN_REF_PREFIX}{m[2]}" if code == ADMIN_MANUAL else m[2]


# ── Trình bày một dòng thực phẩm ─────────────────────────────────────────────
def food_ref(food: Food) -> str:
    code = source_code(food)
    ref = food.source_ref.removeprefix(ADMIN_REF_PREFIX) if code == ADMIN_MANUAL else food.source_ref
    return f"{REF_PREFIX.get(code, 'VN')}:{ref}"


_prep = food_preparation


def source_text(food: Food) -> str:
    code = source_code(food)
    label = SHORT_LABELS.get(code, code)
    if code == USDA_SR:
        return f"{label} (dữ liệu thực phẩm Mỹ), fdc_id {food.source_ref}"
    if code == ADMIN_MANUAL:
        return f"{label} (số ước tính), {food.source_ref}"
    return f"{label}, mã {food.source_ref}"


OPTION_SOURCE = {VN2007: "Bảng thành phần thực phẩm Việt Nam", USDA_SR: "USDA (dữ liệu thực phẩm Mỹ)",
                 ADMIN_MANUAL: "Quản trị viên nhập (số ước tính)"}


def option(food: Food) -> dict:
    """Một lựa chọn để agent hỏi lại: tên trong nguồn, nhãn nguồn ngắn (không mã, không năm), trạng thái và food_ref.
    Không có số liệu dinh dưỡng."""
    return {"food_ref": food_ref(food), "ten": food.name_vi,
            "nguon": OPTION_SOURCE.get(source_code(food), "Bảng thành phần thực phẩm Việt Nam"),
            "trang_thai": PREPARATION_LABELS_VI[_prep(food)]}


def _options(foods: list[Food]) -> list[dict]:
    seen: set[int] = set()
    out = []
    for f in foods:
        if f.id not in seen:
            seen.add(f.id)
            out.append(option(f))
    return out[:MAX_OPTIONS]


# ── Chọn món (quy tắc chung ở services/foods/resolve.py) ────────────────────
_WHY = {REASON_SUGGESTIONS_ONLY: "chỉ có các mục gần giống (gợi ý)",
        REASON_MULTIPLE: "có nhiều mục khớp hoặc không có mục trùng đúng tên"}


_COOKING_MODIFIER_WORDS = frozenset({
    "song", "chin", "nau", "da", "qua", "che", "bien",
    "luoc", "nuong", "hap", "chien", "ran", "xao", "kho", "om", "quay", "ham", "rim", "rang", "say",
    "raw", "cooked", "boiled", "grilled", "fried", "roasted", "steamed", "baked", "stewed", "moist", "heat",
})


def _content_token_pairs(text: str) -> list[tuple[str, str]]:
    """Tách cặp (có_dấu, không_dấu) bỏ qua từ chỉ cách chế biến nếu còn từ nội dung khác."""
    pairs = []
    for w in accent_words(text):
        n = normalize_search(w)
        if n:
            pairs.append((w, n))
    content = [(a, n) for a, n in pairs if n not in _COOKING_MODIFIER_WORDS]
    return content or pairs


def _word_matches_food(food: Food, t_acc: str, t_norm: str, *, allow_prefix: bool = True) -> bool:
    vi_acc = accent_words(food.name_vi or "")
    vi_norm = [normalize_search(w) for w in vi_acc]
    en_norm = normalize_search(f"{food.name_en or ''} {food.name_original or ''}").split()

    # Khớp với tên tiếng Anh / tên gốc
    if any(w == t_norm or (allow_prefix and len(t_norm) >= 3 and w.startswith(t_norm)) for w in en_norm):
        return True
    # Khớp với tên tiếng Việt: từ gõ CÓ DẤU thì phải khớp đúng dấu (tránh "bò" khớp "bỏ")
    if t_acc != t_norm:
        if any(w == t_acc or (allow_prefix and len(t_acc) >= 3 and w.startswith(t_acc)) for w in vi_acc):
            return True
    else:
        if any(w == t_norm or (allow_prefix and len(t_norm) >= 3 and w.startswith(t_norm)) for w in vi_norm):
            return True
    return False


def _tokens_match_food(food: Food, query_text: str, *, allow_prefix: bool = True, require_all: bool = False) -> bool:
    pairs = _content_token_pairs(query_text)
    if not pairs:
        return True
    if any(len(n) >= 2 for _, n in pairs):
        pairs = [(a, n) for a, n in pairs if len(n) >= 2]
    check = all if require_all else any
    return check(_word_matches_food(food, t_acc, t_norm, allow_prefix=allow_prefix) for t_acc, t_norm in pairs)


async def _food_matches_query(db: AsyncSession, food: Food, food_query: str) -> bool:
    """Kiểm tra `food` lấy theo `food_ref` có thực sự liên quan tới `food_query` không (chống LLM bịa ref)."""
    raw = (food_query or "").strip()
    if not raw:
        return True
    stripped = re.sub(r"\([^)]*\)", " ", raw)
    stripped = re.sub(r"\s+", " ", stripped).strip()
    candidates = [q for q in dict.fromkeys((raw, stripped)) if q]

    for q in candidates:
        if _tokens_match_food(food, q):
            return True
        # Kiểm tra cụm đích đã duyệt (vd. "tôm hùm phương bắc (thịt)" chứa "tôm hùm" → đòi hỏi đủ "lobster")
        norm_tokens = normalize_search(q).split()
        for dst_tokens, _ in matched_target_phrases(norm_tokens):
            if _tokens_match_food(food, " ".join(dst_tokens), require_all=True):
                return True

    # Thử đối chiếu qua dịch máy OPUS-MT (trường hợp user/agent hỏi tiếng Việt còn tên DB là tiếng Anh)
    seen_queries: list[str] = []
    for q in candidates:
        content_query = " ".join(a for a, _ in _content_token_pairs(q)).strip()
        for sub_q in (content_query, q):
            if sub_q and sub_q not in seen_queries:
                seen_queries.append(sub_q)
    for q in seen_queries:
        for alt_tokens, _ in await translate_food_query(q):
            en_text = " ".join(alt_tokens)
            if en_text and _tokens_match_food(food, en_text):
                return True

    # Thử tra cứu bình thường (hỗ trợ từ đồng nghĩa / từ khoá đã duyệt / món chỉ có dạng sống)
    for q in candidates:
        try:
            matches = await search_foods(db, q, limit=20)
            if any(m.food.id == food.id for m in matches):
                return True
        except RawOnlyFoodQuery as raw_err:
            if any(f.id == food.id for f in raw_err.foods):
                return True
        except AmbiguousFoodQuery as amb:
            if any(f.id == food.id for m in amb.meanings for f in m.foods):
                return True
        except (FoodQueryError, FoodLookupError):
            pass
    return False


async def resolve_food(db: AsyncSession, food_query: str, ref: str | None) -> tuple[str, Food | None, dict]:
    """(trạng thái, mục để ghi, thông tin thêm). Trạng thái WRITTEN nghĩa là ĐƯỢC ghi `food`."""
    if ref is not None:
        food = await food_by_source_ref(db, *parse_food_ref(ref))
        if food is None:
            return NOT_FOUND, None, {"ly_do": "Không có mục thực phẩm với food_ref này; hãy hỏi lại người dùng."}
        if await _food_matches_query(db, food, food_query):
            return WRITTEN, food, {}
        logger.warning("agent log_meal rejected mismatched food_ref")
    # search_foods tra theo tên ở module này lúc gọi (test thay được bằng monkeypatch)
    r = await resolve_shared(db, food_query, search=search_foods, limit=MAX_OPTIONS)
    if r.status == MATCH:
        return WRITTEN, r.food, {}
    if r.status == NOT_FOUND_SHARED:
        return NOT_FOUND, None, {"ly_do": "Bảng thực phẩm không có mục nào khớp."}
    if r.status == RAW_ONLY_SHARED:
        return RAW_ONLY, None, {"mon": r.dish, "lua_chon": _options(r.choices)}
    why = f"'{r.term}' có nhiều nghĩa" if r.reason == REASON_AMBIGUOUS else _WHY[r.reason]
    return ASK_AGAIN, None, {"ly_do": why, "lua_chon": _options(r.choices)}


async def _warnings(db: AsyncSession, user_id: uuid.UUID, domains: tuple[str, ...]) -> list[dict]:
    async with db.begin_nested():
        res = await db.execute(select(UserProfile.medical_conditions).where(UserProfile.user_id == user_id))
        conditions = res.scalar_one_or_none()
    return health_warnings(conditions, domains)


async def _meal_warnings(db: AsyncSession, user_id: uuid.UUID, food_name: str) -> list[dict]:
    async with db.begin_nested():
        profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
        summary = await meal_service.daily_summary(db, user_id, meal_service.today_vn())
    conditions = list(profile.medical_conditions or ()) if profile is not None else []
    dietary = profile.dietary_restrictions if profile is not None else None
    merged = await contextual_meal_warnings_with_ai(
        conditions,
        dietary,
        summary.get("eaten"),
        summary.get("target"),
        [food_name],
        entries_count=int(summary.get("entries_count") or 1),
    )
    # Gộp cảnh báo từ toàn nhật ký ngày (nếu có món trước đó vượt ngưỡng)
    seen = {w["id"] for w in merged}
    for w in summary.get("health_warnings") or ():
        # Tóm tắt ngày giữ cảnh báo mọi lĩnh vực (cho HealthNotice); kết quả ghi bữa ăn chỉ kèm dinh dưỡng và chung
        if w.get("domain") not in ("nutrition", "general"):
            continue
        if w["id"] not in seen:
            seen.add(w["id"])
            merged.append(w)
    return merged


# ── Ghi bữa ăn ───────────────────────────────────────────────────────────────
async def log_meal(
    db: AsyncSession,
    user_id: uuid.UUID,
    food_query: str,
    grams: Any,
    meal_type: Any,
    ref: str | None = None,
) -> dict:
    """Ghi một món vào nhật ký HÔM NAY (giờ VN) của user_id — chỉ khi chắc chắn đúng món (xem docstring đầu file)."""
    try:
        g = check_grams(grams)
        mt = check_meal_type(meal_type)
        if ref is not None:
            parse_food_ref(ref)
        elif not isinstance(food_query, str):
            raise AgentInputError("food_query phải là chuỗi.")
    except AgentInputError as exc:
        return {"status": INVALID, "loi": str(exc)}
    try:
        try:
            status, food, extra = await resolve_food(db, food_query, ref)
        except FoodQueryError as exc:
            return {"status": INVALID, "loi": str(exc)}
        if status != WRITTEN or food is None:
            return {"status": status, **extra, "da_ghi": False}
        async with db.begin_nested():
            meal = await meal_service.create_meal(db, user_id, food.id, g, mt)
        warnings = await _meal_warnings(db, user_id, food.name_vi)
    except (SQLAlchemyError, FoodLookupError, meal_service.MealFoodNotFoundError) as exc:
        logger.error("agent log_meal failed: %s", type(exc).__name__)
        return {"status": UNAVAILABLE, "loi": UNAVAILABLE_MEAL, "da_ghi": False}

    raw_note = None
    if says_cooked(food_query) and _prep(food) is not FoodPreparation.COOKED:
        raw_note = ("Người dùng đã chọn dòng không phải dạng nấu chín: nói rõ đây là số liệu của thực phẩm theo "
                    "trạng thái ghi ở trên, không phải của món đã nấu.")
    label = MEAL_TYPE_LABELS[mt]
    return {
        "status": WRITTEN,
        "da_ghi": True,
        "kind": "meal",
        "meal_id": str(meal.id),
        "ten": food.name_vi,
        "nguon": source_text(food),
        "food_ref": food_ref(food),
        "trang_thai": PREPARATION_LABELS_VI[_prep(food)],
        "grams": meal.grams,
        "meal_type": mt.value,
        "bua": label,
        "ngay": meal.eaten_on.isoformat(),
        **{k: getattr(meal, k) for k in NUTRIENTS},
        "ghi_chu_trang_thai": raw_note,
        "cach_sua": EDIT_MEAL_HINT,
        "summary": f"Đã ghi {vn_number(meal.grams)} g {food.name_vi} vào {label} ngày {meal.eaten_on.isoformat()}",
        "health_warnings": warnings,
        # Nguồn của CHÍNH dòng vừa ghi: công cụ lấy ra đưa vào sources của lượt (không gửi cho mô hình)
        "citation": citation(food),
    }


# ── Ghi số đo ────────────────────────────────────────────────────────────────
async def log_body_metric(
    db: AsyncSession,
    user_id: uuid.UUID,
    weight_kg: Any,
    waist_cm: Any = None,
    replace: bool = False,
) -> dict:
    """Ghi cân nặng (và vòng eo nếu có) HÔM NAY của user_id. Đã có số đo hôm nay mà replace=False → không ghi."""
    try:
        w = check_weight(weight_kg)
        waist = check_waist(waist_cm)
        if not isinstance(replace, bool):
            raise AgentInputError("replace phải là true hoặc false.")
    except AgentInputError as exc:
        return {"status": INVALID, "loi": str(exc)}
    day = meal_service.today_vn()
    try:
        async with db.begin_nested():
            res = await db.execute(select(BodyMetric).where(BodyMetric.user_id == user_id,
                                                            BodyMetric.measured_on == day))
            old = res.scalar_one_or_none()
            old_values = {"weight_kg": old.weight_kg, "waist_cm": old.waist_cm} if old else None
            if old is not None and not replace:
                return {"status": METRIC_EXISTS, "da_ghi": False, "ngay": day.isoformat(),
                        "so_do_cu": old_values, "so_do_moi": {"weight_kg": w, "waist_cm": waist},
                        "ly_do": "Hôm nay đã có số đo; hỏi người dùng có muốn thay bằng số mới không."}
            fields: dict = {"weight_kg": w}
            if waist is not None:
                fields["waist_cm"] = waist
            metric, created = await progress_service.upsert_body_metric(db, user_id, day, fields)
        warnings = await _warnings(db, user_id, ("general",))
    except (SQLAlchemyError, progress_service.ProgressDateError) as exc:
        logger.error("agent log_body_metric failed: %s", type(exc).__name__)
        return {"status": UNAVAILABLE, "loi": UNAVAILABLE_METRIC, "da_ghi": False}

    waist_text = f", vòng eo {vn_number(metric.waist_cm)} cm" if metric.waist_cm is not None else ""
    return {
        "status": WRITTEN,
        "da_ghi": True,
        "kind": "body_metric",
        "thao_tac": "tao_moi" if created else "thay_the",
        "ngay": metric.measured_on.isoformat(),
        "weight_kg": metric.weight_kg,
        "waist_cm": metric.waist_cm,
        "so_do_cu": None if created else old_values,
        "cach_sua": EDIT_METRIC_HINT,
        "summary": f"Đã ghi cân nặng {vn_number(metric.weight_kg)} kg{waist_text} ngày {metric.measured_on.isoformat()}",
        "health_warnings": warnings,
    }


# ── Tương thích Telegram Bot & ghi buổi tập tự do ───────────────────────────
def _normalize_meal_type(raw: str | None) -> MealType:
    val = (raw or "").strip().lower()
    mapping = {
        "sang": MealType.SANG,
        "sáng": MealType.SANG,
        "trua": MealType.TRUA,
        "trưa": MealType.TRUA,
        "toi": MealType.TOI,
        "tối": MealType.TOI,
        "phu": MealType.PHU,
        "phụ": MealType.PHU,
    }
    return mapping.get(val, MealType.PHU)


async def log_meal_for_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    food_query: str,
    grams: float,
    meal_type: str = "phu",
) -> dict:
    """Tra món ăn trong DB rồi ghi một mục MealLog cho user_id (dùng bởi Telegram Bot)."""
    from services.foods.lookup import resolve_best_food

    food, _ = await resolve_best_food(db, food_query)
    if food is None:
        raise ValueError(f"Không tìm thấy thực phẩm '{food_query}' trong từ điển FitAI.")

    mt = _normalize_meal_type(meal_type)
    entry = await meal_service.create_meal(
        db=db,
        user_id=user_id,
        food_id=food.id,
        grams=grams,
        meal_type=mt,
    )
    await db.commit()
    return {
        "status": "logged",
        "meal_id": str(entry.id),
        "food_name": food.name_vi,
        "grams": entry.grams,
        "meal_type": entry.meal_type.value,
        "eaten_on": entry.eaten_on.isoformat(),
        "energy_kcal": entry.energy_kcal,
        "protein_g": entry.protein_g,
        "fat_g": entry.fat_g,
        "carb_g": entry.carb_g,
    }


async def log_body_metric_for_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    weight_kg: float,
    waist_cm: float | None = None,
) -> dict:
    """Ghi nhận cân nặng (và tuỳ chọn vòng eo) hôm nay cho user_id."""
    fields: dict = {"weight_kg": round(float(weight_kg), 2)}
    if waist_cm is not None:
        fields["waist_cm"] = round(float(waist_cm), 1)
    metric, inserted = await progress_service.upsert_body_metric(
        db=db,
        user_id=user_id,
        measured_on=None,
        fields=fields,
    )
    await db.commit()
    return {
        "status": "created" if inserted else "updated",
        "measured_on": metric.measured_on.isoformat(),
        "weight_kg": metric.weight_kg,
        "waist_cm": metric.waist_cm,
    }


async def log_workout_for_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    activity_name: str,
    duration_min: int,
    intensity: str = "moderate",
    category: str = "other",
    notes: str | None = None,
) -> dict:
    """Ghi nhận một buổi tập tự do hôm nay cho user_id (không ước tính kcal đốt)."""
    from services.training import workouts as workout_service

    entry = await workout_service.create_workout(
        db=db,
        user_id=user_id,
        activity_name=activity_name,
        duration_min=int(duration_min),
        category=workout_service.normalize_workout_category(category),
        intensity=workout_service.normalize_workout_intensity(intensity),
        notes=notes,
    )
    await db.commit()
    return {
        "status": "logged",
        "workout_id": str(entry.id),
        "trained_on": entry.trained_on.isoformat(),
        "activity_name": entry.activity_name,
        "category": entry.category.value,
        "duration_min": entry.duration_min,
        "intensity": entry.intensity.value,
        "notes": entry.notes,
    }
