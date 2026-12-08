"""Phân tích thành phần ẩn gây dị ứng & rủi ro thói quen ăn bằng AI cho nhật ký bữa ăn.

Bổ sung tầng LLM bên trên bộ quy tắc từ khoá ở `services/health_rules.py` để phát hiện các món
hỗn hợp/ngoại nhập mà tên món không ghi rõ nguyên liệu (vd. Lẩu Thái, Bún bò Huế, Takoyaki,
Pad Thái, Bánh bông lan, Chả giò...) khi người dùng tự khai báo dị ứng hoặc bệnh lý liên quan.

Luôn chạy an toàn: có cache theo bộ (dị ứng, bệnh lý, danh sách món), timeout ngắn và tự fallback
về kết quả rule-based nếu thiếu API key hoặc nhà cung cấp AI tạm thời lỗi. Chỉ cache câu trả lời
hợp lệ; lỗi, timeout, hết hạn mức hay JSON hỏng không được cache để lần sau gọi lại.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from collections import OrderedDict
from typing import Any, Iterable

from langchain_core.messages import HumanMessage, SystemMessage

from core.config import settings
from services.ai_agents.llm_factory import build_chat_llm, message_text
from services.health_rules import (
    DESIGN_RULE,
    contextual_meal_warnings,
    declared_conditions,
    dietary_allergen_warnings,
)

logger = logging.getLogger(__name__)

_CACHE_MAX = 512
# Thời gian tối đa chờ LLM trả lời cho một lần kiểm tra món (giây).
MEAL_SAFETY_AI_TIMEOUT_SECONDS = 20.0
_RISK_CACHE: OrderedDict[tuple[str, tuple[str, ...], tuple[str, ...]], list[dict]] = OrderedDict()

_RELEVANT_HABIT_CONDITIONS = frozenset({"cardiovascular", "hypertension", "stroke", "metabolic"})
_ALLOWED_HABIT_CODES = frozenset({"cardiovascular", "hypertension", "stroke", "metabolic"})

_SYSTEM_PROMPT = (
    "Bạn là bộ kiểm tra an toàn thực phẩm cho ứng dụng FitAI. "
    "Nhiệm vụ: xem danh sách tên món ăn người dùng đã ghi hôm nay và đối chiếu với phần "
    "dị ứng/kiêng cữ cùng bệnh lý (nếu có) để phát hiện MÓN CÓ NGUY CƠ CHỨA THÀNH PHẦN ẨN.\n"
    "Quy tắc:\n"
    "1. Chỉ gắn cờ những món phổ biến thường chứa thành phần mà người dùng kiêng/dị ứng "
    "(vd. Lẩu Thái/Bánh xèo/Chả giò/Takoyaki với hải sản; Bún bò Huế có mắm ruốc/tôm; "
    "Pad Thái có đậu phộng/tôm khô/nước mắm; Bánh bông lan có trứng/sữa/lúa mì).\n"
    "2. KHÔNG bịa rủi ro cho nguyên liệu đơn thuần an toàn hoặc món thay thế không chứa chất gây dị ứng rõ ràng "
    "(vd. Cơm trắng, Táo, Chuối, Ức gà luộc, Sữa đậu nành, Almond Milk, Coconut Milk, Gluten Free, Dairy Free).\n"
    "3. Với bệnh lý (cardiovascular, hypertension, stroke, metabolic), chỉ gắn cờ món đặc trưng "
    "rất mặn (mắm, đồ muối, nước lèo đậm) hoặc nhiều đường/béo ẩn.\n"
    "4. Trả về DUY NHẤT JSON hợp lệ, KHÔNG kèm markdown hay giải thích ngoài JSON:\n"
    '{"allergen_suspects": [{"food": "Tên món đúng như đầu vào", "reason": "nguyên liệu nghi ngờ ngắn gọn tiếng Việt"}], '
    '"habit_suspects": [{"food": "Tên món đúng như đầu vào", "code": "hypertension|cardiovascular|stroke|metabolic", "reason": "lý do ngắn gọn"}]}'
)


def has_llm_credentials() -> bool:
    """Kiểm tra có API key cho provider LLM đang cấu hình hay không (không gọi mạng)."""
    provider = settings.LLM_PROVIDER.strip().lower()
    if provider == "openrouter":
        return bool((settings.OPENROUTER_API_KEY or "").strip())
    return bool((settings.GOOGLE_API_KEY or "").strip())


def clear_ai_safety_cache() -> None:
    """Xoá cache in-memory (chủ yếu dùng cho unit test)."""
    _RISK_CACHE.clear()


class _InvalidAIResponse(ValueError):
    """LLM trả lời nhưng không phải JSON đúng dạng mong đợi."""


_PAYLOAD_KEYS = ("allergen_suspects", "habit_suspects")


def _is_valid_payload(payload: dict[str, Any]) -> bool:
    """JSON hợp lệ: có ít nhất một khoá mong đợi và mọi khoá có mặt đều là list (có thể rỗng)."""
    present = [k for k in _PAYLOAD_KEYS if k in payload]
    return bool(present) and all(isinstance(payload[k], list) for k in present)


def _classify_ai_error(exc: BaseException) -> str:
    """Phân loại lỗi để ghi log; không đọc/ghi nội dung prompt."""
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError)):
        return "timeout"
    if isinstance(exc, _InvalidAIResponse):
        return "parse"
    name = type(exc).__name__.lower()
    text = str(exc).lower()
    if (
        "ratelimit" in name
        or "resourceexhausted" in name
        or "quota" in name
        or "429" in text
        or "quota" in text
        or "rate limit" in text
        or "resource_exhausted" in text
    ):
        return "quota"
    return "other"


def _extract_json_object(raw: str) -> dict[str, Any]:
    text = (raw or "").strip()
    if not text:
        return {}
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    if fence:
        text = fence.group(1).strip()
    else:
        brace_start = text.find("{")
        brace_end = text.rfind("}")
        if brace_start != -1 and brace_end > brace_start:
            text = text[brace_start : brace_end + 1]
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def _build_ai_warnings_from_payload(
    payload: dict[str, Any],
    *,
    allowed_foods: set[str],
    declared_set: set[str],
    has_dietary: bool,
) -> list[dict]:
    out: list[dict] = []

    if has_dietary:
        suspects_raw = payload.get("allergen_suspects") or []
        matched_items: list[str] = []
        seen: set[str] = set()
        if isinstance(suspects_raw, list):
            for entry in suspects_raw:
                if not isinstance(entry, dict):
                    continue
                food = str(entry.get("food") or "").strip()
                reason = str(entry.get("reason") or "").strip().rstrip(".")
                if not food or food not in allowed_foods or food in seen:
                    continue
                seen.add(food)
                matched_items.append(f"{food} ({reason})" if reason else food)
        if matched_items:
            preview = "; ".join(matched_items[:3]) + ("..." if len(matched_items) > 3 else "")
            out.append({
                "id": "ai_allergy_suspect",
                "domain": "nutrition",
                "codes": ["dietary_restriction"],
                "message": (
                    f"Cảnh báo AI — món có thể ẩn thành phần bạn khai báo kiêng cữ/dị ứng: {preview}; "
                    "hãy kiểm tra kỹ nguyên liệu trước khi dùng và hỏi bác sĩ nếu có dấu hiệu bất thường"
                ),
                "source": DESIGN_RULE,
                "source_short": "Phân tích AI FitAI",
                "source_url": None,
            })

    relevant_codes = declared_set & _RELEVANT_HABIT_CONDITIONS
    if relevant_codes:
        habits_raw = payload.get("habit_suspects") or []
        habit_items: list[str] = []
        hit_codes: list[str] = []
        seen_h: set[str] = set()
        if isinstance(habits_raw, list):
            for entry in habits_raw:
                if not isinstance(entry, dict):
                    continue
                food = str(entry.get("food") or "").strip()
                code = str(entry.get("code") or "").strip()
                reason = str(entry.get("reason") or "").strip().rstrip(".")
                if not food or food not in allowed_foods or food in seen_h:
                    continue
                if code in _ALLOWED_HABIT_CODES and code in declared_set:
                    if code not in hit_codes:
                        hit_codes.append(code)
                seen_h.add(food)
                habit_items.append(f"{food} ({reason})" if reason else food)
        if habit_items:
            preview = "; ".join(habit_items[:3])
            out.append({
                "id": "ai_habit_suspect",
                "domain": "nutrition",
                "codes": hit_codes or sorted(relevant_codes),
                "message": (
                    f"Cảnh báo AI — món ăn hôm nay có thể cần lưu ý với bệnh lý của bạn: {preview}; "
                    "hãy cân đối khẩu phần và hỏi bác sĩ nếu cần"
                ),
                "source": DESIGN_RULE,
                "source_short": "Phân tích AI FitAI",
                "source_url": None,
            })

    return out


async def analyze_hidden_meal_risks(
    dietary_restrictions: str | None,
    conditions: Iterable[str],
    food_names: Iterable[str],
) -> list[dict]:
    """Gọi LLM nhẹ để kiểm tra món ăn có thành phần ẩn liên quan dị ứng / bệnh lý hay không."""
    dietary_clean = (dietary_restrictions or "").strip()
    declared = declared_conditions(conditions)
    declared_set = set(declared)
    foods = [f.strip() for f in dict.fromkeys(food_names) if f and f.strip()]
    if not foods:
        return []
    if not dietary_clean and not (declared_set & _RELEVANT_HABIT_CONDITIONS):
        return []
    if not has_llm_credentials():
        return []

    cache_key = (
        dietary_clean.lower(),
        tuple(sorted(declared_set)),
        tuple(sorted(foods)),
    )
    if cache_key in _RISK_CACHE:
        _RISK_CACHE.move_to_end(cache_key)
        return [dict(w) for w in _RISK_CACHE[cache_key]]

    human_prompt = (
        f"Dị ứng / thực phẩm kiêng của người dùng: {dietary_clean or 'Không khai báo'}\n"
        f"Bệnh lý liên quan ăn uống: {', '.join(sorted(declared_set & _RELEVANT_HABIT_CONDITIONS)) or 'Không có'}\n"
        f"Các món ăn đã ghi hôm nay: {json.dumps(foods, ensure_ascii=False)}"
    )

    try:
        llm = build_chat_llm(temperature=0.0, reasoning_effort="none")
        resp = await asyncio.wait_for(
            llm.ainvoke([SystemMessage(content=_SYSTEM_PROMPT), HumanMessage(content=human_prompt)]),
            timeout=MEAL_SAFETY_AI_TIMEOUT_SECONDS,
        )
        raw_text = message_text(getattr(resp, "content", ""))
        payload = _extract_json_object(raw_text)
        if not _is_valid_payload(payload):
            raise _InvalidAIResponse("unexpected AI response shape")
        warnings = _build_ai_warnings_from_payload(
            payload,
            allowed_foods=set(foods),
            declared_set=declared_set,
            has_dietary=bool(dietary_clean),
        )
    except Exception as exc:
        # Không lưu cache để lần sau thử lại. Log chỉ có tên lớp lỗi và loại lỗi,
        # không có tên món, điều kiêng hay bệnh lý.
        logger.warning(
            "AI hidden meal risk check failed: error=%s kind=%s",
            type(exc).__name__,
            _classify_ai_error(exc),
        )
        return []

    # Chỉ tới đây khi AI trả lời hợp lệ (kể cả hợp lệ nhưng không có rủi ro).
    _RISK_CACHE[cache_key] = [dict(w) for w in warnings]
    if len(_RISK_CACHE) > _CACHE_MAX:
        _RISK_CACHE.popitem(last=False)
    return warnings


async def contextual_meal_warnings_with_ai(
    conditions,
    dietary_restrictions: str | None,
    eaten: dict | None,
    target: dict | None,
    food_names: Iterable[str],
    entries_count: int = 0,
    domains: Iterable[str] = ("nutrition", "general"),
    *,
    base_warnings: list[dict] | None = None,
) -> list[dict]:
    """Hợp nhất cảnh báo rule-based với phân tích AI cho các món chưa bị bắt bởi từ khoá."""
    foods = [f.strip() for f in food_names if f and f.strip()]
    merged = (
        list(base_warnings)
        if base_warnings is not None
        else contextual_meal_warnings(
            conditions,
            dietary_restrictions,
            eaten,
            target,
            foods,
            entries_count=entries_count,
            domains=domains,
        )
    )

    if not foods or not entries_count:
        return merged

    # Chỉ gửi sang AI những món chưa khớp trực tiếp qua từ khoá dị ứng để tiết kiệm token
    unflagged_for_allergy: list[str] = []
    if (dietary_restrictions or "").strip():
        for name in dict.fromkeys(foods):
            if not dietary_allergen_warnings(dietary_restrictions, [name]):
                unflagged_for_allergy.append(name)

    declared_set = set(declared_conditions(conditions))
    has_habit_cond = bool(declared_set & _RELEVANT_HABIT_CONDITIONS)
    candidate_foods = unflagged_for_allergy if not has_habit_cond else list(dict.fromkeys(foods))

    if not candidate_foods:
        return merged

    ai_warnings = await analyze_hidden_meal_risks(
        dietary_restrictions if unflagged_for_allergy else None,
        conditions,
        candidate_foods,
    )
    if not ai_warnings:
        return merged

    # Nếu user có món đã bị rule bắt trực tiếp thì loại món đó khỏi allergen_suspects nếu cần ở lớp ngoài;
    # riêng analyze_hidden_meal_risks kiểm tra mọi món truyền vào.
    existing_ids = {w["id"] for w in merged}
    new_ai = [w for w in ai_warnings if w["id"] not in existing_ids]
    if not new_ai:
        return merged

    allergy_ai = [w for w in new_ai if w["id"] == "ai_allergy_suspect"]
    other_ai = [w for w in new_ai if w["id"] != "ai_allergy_suspect"]
    return [*allergy_ai, *merged, *other_ai]
