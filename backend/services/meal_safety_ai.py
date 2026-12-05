"""Hệ thống Adaptive 3 tầng phát hiện dị ứng & thói quen ăn uống cho nhật ký bữa ăn.

Kiến trúc 3 tầng:
  1. Rule có dấu & phân loại hải sản (cá biển thuộc hải sản; cá sông tách riêng; 'cà phê' không nhầm 'cá') ở `health_rules.py`.
  2. Semantic Embedding cục bộ bằng `BAAI/bge-m3` (dùng chung singleton từ `intent_classifier`, ~15ms, không timeout).
  3. LLM phân tích thành phần ẩn + lưu bền vững xuống bảng PostgreSQL `dish_safety_cache` (Adaptive learning:
     món mới được học 1 lần, các lần sau tra thẳng DB nhanh & ổn định 100%).
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from collections import OrderedDict
from typing import Any, Iterable

import numpy as np
from langchain_core.messages import HumanMessage, SystemMessage
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from models.dish_safety_cache import DishSafetyCache
from services.ai_agents.llm_factory import build_chat_llm
from services.health_rules import (
    DESIGN_RULE,
    _norm_vn,
    contextual_meal_warnings,
    declared_conditions,
    dietary_allergen_warnings,
)

logger = logging.getLogger(__name__)

_CACHE_MAX = 512
_AI_TIMEOUT_SECONDS = 12.0
_RISK_CACHE: OrderedDict[tuple[str, tuple[str, ...], tuple[str, ...]], list[dict]] = OrderedDict()
_MEMORY_DISH_CACHE: OrderedDict[str, dict[str, Any]] = OrderedDict()

_RELEVANT_HABIT_CONDITIONS = frozenset({"cardiovascular", "hypertension", "stroke", "metabolic"})
_ALLOWED_HABIT_CODES = frozenset({"cardiovascular", "hypertension", "stroke", "metabolic"})

# Hồ sơ ngữ nghĩa cho tầng BAAI/bge-m3 (song ngữ Việt-Anh + món ẩn điển hình)
_SEMANTIC_PROFILES: tuple[tuple[str, str, str, tuple[str, ...]], ...] = (
    (
        "seafood",
        "hải sản đồ biển tôm cua ghẹ mực bạch tuộc ốc sò nghêu hàu cá biển",
        "Món hải sản tôm cua ghẹ mực bạch tuộc nghêu sò hàu cá biển cá hồi cá ngừ cá thu mắm tôm mắm ruốc nước mắm bún mắm lẩu thái hủ tiếu nam vang bánh xèo takoyaki",
        ("hai san", "seafood", "shellfish", "tom cua", "giap xac", "tom", "cua", "muc", "so", "oc", "ngao", "hau"),
    ),
    (
        "fish",
        "cá cá sông cá đồng cá nước ngọt cá biển fish",
        "Món cá rô cá chép cá lóc cá trắm cá thu cá hồi cá ngừ chả cá bún cá canh chua cá nước mắm",
        ("ca", "fish", "ca song", "ca nuoc ngot", "ca bien"),
    ),
    (
        "peanut_nuts",
        "đậu phộng lạc hạt điều hạnh nhân óc chó peanut nut",
        "Món có đậu phộng lạc rang bơ đậu phộng tương đậu phộng hạt điều hạnh nhân óc chó pad thái gỏi cuốn sốt đậu",
        ("dau phong", "lac", "peanut", "hat", "nut", "tree nut"),
    ),
    (
        "dairy",
        "sữa lactose phô mai kem sữa bơ sữa dairy milk cheese whey",
        "Món từ sữa phô mai cheese kem tươi whey yogurt sữa chua bánh flan trà sữa latte kem béo",
        ("sua", "lactose", "dairy", "bo sua", "pho mai", "milk"),
    ),
    (
        "egg",
        "trứng gà trứng vịt trứng cút egg",
        "Món chứa trứng ốp la trứng cút mayonnaise bánh bông lan bánh flan cơm chiên trứng",
        ("trung", "egg"),
    ),
    (
        "gluten",
        "gluten lúa mì bột mì bánh mì mì sợi wheat bread",
        "Món chứa bột mì gluten bánh mì mì gói mì ý pasta bánh quy pizza takoyaki bánh bông lan",
        ("gluten", "lua mi", "bot mi", "wheat"),
    ),
    (
        "soy",
        "đậu nành đậu tương đậu phụ tàu hũ soy tofu",
        "Món từ đậu nành đậu phụ tàu hũ nước tương chao sữa đậu nành miso",
        ("dau nanh", "dau tuong", "soy"),
    ),
)

_NEUTRAL_SAFE_ANCHOR = "cà phê sữa đá nước lọc cơm trắng táo chuối rau muống luộc dưa leo cà chua"
_PROFILE_EMBEDDINGS: dict[str, Any] = {}

_SYSTEM_PROMPT = (
    "Bạn là chuyên gia an toàn thực phẩm của ứng dụng FitAI. "
    "Nhiệm vụ: với mỗi tên món ăn trong danh sách, hãy phân tích THÀNH PHẦN NGUYÊN LIỆU PHỔ BIẾN "
    "(kể cả gia vị/nước dùng ẩn) và gắn thẻ dị ứng + thói quen ăn uống.\n"
    "Quy tắc:\n"
    "1. Món hỗn hợp Việt/Á (vd. Hủ tiếu Nam Vang -> tôm, mực, thịt heo, gan heo, trứng cút, hủ tiếu; "
    "Bún bò Huế -> thịt bò, chả cua, mắm ruốc, bún; Lẩu Thái -> tôm, mực, nước mắm; Bún mắm -> mắm cá, tôm, mực; "
    "Pad Thái -> tôm khô, đậu phộng, nước mắm, trứng) phải liệt kê đủ nguyên liệu ẩn.\n"
    "2. Thẻ allergen_tags chỉ lấy từ: seafood, fish, peanut_nuts, dairy, egg, gluten, soy, beef, pork.\n"
    "   Lưu ý: hải sản gồm tôm, cua, ghẹ, mực, bạch tuộc, nghêu, sò, hàu, mắm tôm/ruốc và CÁ BIỂN; "
    "   cá sông (cá rô, cá chép, cá lóc) chỉ gắn 'fish', KHÔNG gắn 'seafood'. Đồ uống như 'Cà phê sữa' KHÔNG gắn 'fish' hay 'seafood'.\n"
    "3. Thẻ habit_tags chỉ lấy từ: high_sodium (mắm, đồ muối, nước lèo đậm), high_sugar, high_saturated_fat.\n"
    "4. Trả về DUY NHẤT JSON hợp lệ, KHÔNG kèm giải thích ngoài JSON:\n"
    '{"dishes": [{"food": "Tên món", "ingredients": ["..."], "allergen_tags": ["..."], "habit_tags": ["..."]}]}'
)

_ALLERGEN_TAG_MAP: dict[str, tuple[str, ...]] = {
    "seafood": ("hai san", "seafood", "shellfish", "tom cua", "giap xac", "tom", "cua", "muc", "so", "oc", "ngao", "hau"),
    "fish": ("ca", "fish", "ca song", "ca nuoc ngot", "ca bien"),
    "peanut_nuts": ("dau phong", "lac", "peanut", "hat", "nut", "tree nut"),
    "dairy": ("sua", "lactose", "dairy", "bo sua", "pho mai", "milk"),
    "egg": ("trung", "egg"),
    "gluten": ("gluten", "lua mi", "bot mi", "wheat"),
    "soy": ("dau nanh", "dau tuong", "soy"),
    "beef": ("thit bo", "beef", "an chay", "chay", "kieng thit", "vegetarian", "vegan", "thit do"),
    "pork": ("thit heo", "thit lon", "pork", "an chay", "chay", "kieng thit", "vegetarian", "vegan", "thit do"),
}


def has_llm_credentials() -> bool:
    """Kiểm tra có API key cho provider LLM đang cấu hình hay không (không gọi mạng)."""
    provider = settings.LLM_PROVIDER.strip().lower()
    if provider == "openrouter":
        return bool((settings.OPENROUTER_API_KEY or "").strip())
    return bool((settings.GOOGLE_API_KEY or "").strip())


def clear_ai_safety_cache() -> None:
    """Xoá cache in-memory (chủ yếu dùng cho unit test)."""
    _RISK_CACHE.clear()
    _MEMORY_DISH_CACHE.clear()
    _PROFILE_EMBEDDINGS.clear()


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


def _get_bge_encoder() -> tuple[Any, Any, Any] | None:
    """Dùng lại singleton encoder BAAI/bge-m3 từ `intent_classifier` (không nạp trùng RAM)."""
    if not settings.INTENT_EMBEDDING_ENABLED:
        return None
    try:
        from services.intent_classifier import _encode_texts, _load_embedding_encoder

        loaded = _load_embedding_encoder(settings.INTENT_EMBEDDING_MODEL)
        if loaded is None:
            return None
        tok, mod = loaded
        return tok, mod, _encode_texts
    except Exception:
        return None


def _semantic_bge_matches(
    dietary_restrictions: str | None,
    candidate_foods: list[str],
) -> list[tuple[str, str]]:
    """Tầng BAAI/bge-m3: so khớp ngữ nghĩa vector giữa món ăn và hồ sơ dị ứng trên CPU."""
    dietary_clean = (dietary_restrictions or "").strip()
    if not dietary_clean or not candidate_foods:
        return []
    encoder = _get_bge_encoder()
    if encoder is None:
        return []
    tok, mod, encode_fn = encoder

    try:
        if "profiles" not in _PROFILE_EMBEDDINGS:
            restr_texts = [p[1] for p in _SEMANTIC_PROFILES]
            food_texts = [p[2] for p in _SEMANTIC_PROFILES]
            all_vecs = encode_fn([*restr_texts, *food_texts, _NEUTRAL_SAFE_ANCHOR], tok, mod)
            n = len(_SEMANTIC_PROFILES)
            _PROFILE_EMBEDDINGS["profiles"] = {
                _SEMANTIC_PROFILES[i][0]: {
                    "restr_vec": all_vecs[i],
                    "food_vec": all_vecs[n + i],
                    "keywords": _SEMANTIC_PROFILES[i][3],
                }
                for i in range(n)
            }
            _PROFILE_EMBEDDINGS["neutral_vec"] = all_vecs[-1]

        profiles = _PROFILE_EMBEDDINGS["profiles"]
        neutral_vec = _PROFILE_EMBEDDINGS["neutral_vec"]

        # Kích hoạt những nhóm dị ứng phù hợp với chuỗi user khai báo
        active_tags: list[str] = []
        restr_vec = encode_fn([dietary_clean], tok, mod)[0]
        for tag, info in profiles.items():
            if dietary_allergen_warnings(dietary_clean, info["keywords"]):
                active_tags.append(tag)
                continue
            # Dùng trực tiếp từ khoá ngắn của nhóm để check với dietary_clean qua _norm_vn
            d_norm = _norm_vn(dietary_clean)
            if any(f" {k} " in d_norm for k in info["keywords"]):
                active_tags.append(tag)
            elif float(np.dot(restr_vec, info["restr_vec"])) >= 0.68:
                active_tags.append(tag)

        food_vecs = encode_fn(candidate_foods, tok, mod)
        hits: list[tuple[str, str]] = []
        for idx, food in enumerate(candidate_foods):
            f_vec = food_vecs[idx]
            neutral_sim = float(np.dot(f_vec, neutral_vec))
            matched_reason = ""
            if active_tags:
                best_tag = ""
                best_sim = -1.0
                for tag in active_tags:
                    sim = float(np.dot(f_vec, profiles[tag]["food_vec"]))
                    if sim > best_sim:
                        best_sim = sim
                        best_tag = tag
                if best_sim >= 0.58 and (best_sim - neutral_sim) >= 0.05:
                    matched_reason = f"tương đồng ngữ nghĩa nhóm {best_tag} (BGE-M3)"
            else:
                # Dị ứng ngoài danh mục định sẵn (vd. 'dị ứng măng'): so trực tiếp vector
                direct_sim = float(np.dot(f_vec, restr_vec))
                if direct_sim >= 0.66 and (direct_sim - neutral_sim) >= 0.06:
                    matched_reason = "tương đồng ngữ nghĩa với mục kiêng cữ (BGE-M3)"
            if matched_reason:
                hits.append((food, matched_reason))
        return hits
    except Exception as exc:
        logger.debug("BGE-M3 semantic safety check skipped (%s)", type(exc).__name__)
        return []


async def _load_cached_dishes(
    db: AsyncSession | None,
    foods: list[str],
) -> dict[str, dict[str, Any]]:
    """Đọc kiến thức món đã học từ RAM + PostgreSQL `dish_safety_cache`."""
    found: dict[str, dict[str, Any]] = {}
    missing_keys: list[tuple[str, str]] = []
    for food in foods:
        key = _norm_vn(food).strip()
        if not key:
            continue
        if key in _MEMORY_DISH_CACHE:
            _MEMORY_DISH_CACHE.move_to_end(key)
            found[food] = _MEMORY_DISH_CACHE[key]
        else:
            missing_keys.append((food, key))

    if db is not None and missing_keys:
        try:
            keys_only = [k for _, k in missing_keys]
            rows = (
                await db.execute(select(DishSafetyCache).where(DishSafetyCache.dish_key.in_(keys_only)))
            ).scalars().all()
            by_key = {
                r.dish_key: {
                    "display_name": r.display_name,
                    "ingredients": list(r.ingredients or ()),
                    "allergen_tags": list(r.allergen_tags or ()),
                    "habit_tags": list(r.habit_tags or ()),
                }
                for r in rows
            }
            for food, key in missing_keys:
                if key in by_key:
                    found[food] = by_key[key]
                    _MEMORY_DISH_CACHE[key] = by_key[key]
                    if len(_MEMORY_DISH_CACHE) > _CACHE_MAX:
                        _MEMORY_DISH_CACHE.popitem(last=False)
        except Exception as exc:
            logger.debug("Read dish_safety_cache skipped (%s)", type(exc).__name__)

    return found


async def _persist_learned_dishes(
    db: AsyncSession | None,
    learned: dict[str, dict[str, Any]],
) -> None:
    """Lưu món vừa phân tích vào RAM và PostgreSQL `dish_safety_cache` (SAVEPOINT an toàn)."""
    for food, data in learned.items():
        key = _norm_vn(food).strip()
        if not key:
            continue
        _MEMORY_DISH_CACHE[key] = data
        if len(_MEMORY_DISH_CACHE) > _CACHE_MAX:
            _MEMORY_DISH_CACHE.popitem(last=False)

    if db is None or not learned:
        return

    try:
        async with db.begin_nested():
            for food, data in learned.items():
                key = _norm_vn(food).strip()
                if not key:
                    continue
                stmt = (
                    pg_insert(DishSafetyCache)
                    .values(
                        dish_key=key[:255],
                        display_name=food[:255],
                        ingredients=[str(x)[:120] for x in (data.get("ingredients") or [])[:15]],
                        allergen_tags=[str(x)[:64] for x in (data.get("allergen_tags") or [])[:12]],
                        habit_tags=[str(x)[:64] for x in (data.get("habit_tags") or [])[:8]],
                        source="ai",
                    )
                    .on_conflict_do_nothing(index_elements=["dish_key"])
                )
                await db.execute(stmt)
    except Exception as exc:
        logger.debug("Persist dish_safety_cache skipped (%s)", type(exc).__name__)


def _evaluate_dish_knowledge(
    dietary_restrictions: str | None,
    conditions: Iterable[str],
    dish_knowledge: dict[str, dict[str, Any]],
) -> tuple[list[tuple[str, str]], list[tuple[str, list[str], str]]]:
    """Đối chiếu kiến thức nguyên liệu/tag của món với dị ứng & bệnh lý hiện tại."""
    declared = set(declared_conditions(conditions))
    dietary_clean = (dietary_restrictions or "").strip()
    dietary_norm = _norm_vn(dietary_clean)

    allergen_hits: list[tuple[str, str]] = []
    habit_hits: list[tuple[str, list[str], str]] = []

    for food, info in dish_knowledge.items():
        ingredients = [str(x).strip() for x in (info.get("ingredients") or []) if str(x).strip()]
        allergen_tags = [str(x).strip() for x in (info.get("allergen_tags") or []) if str(x).strip()]
        habit_tags = [str(x).strip() for x in (info.get("habit_tags") or []) if str(x).strip()]

        if dietary_clean:
            reasons: list[str] = []
            # 1. Đối chiếu trực tiếp từng nguyên liệu đã học qua rule có dấu
            if ingredients and dietary_allergen_warnings(dietary_clean, ingredients):
                matched_ings = [ing for ing in ingredients if dietary_allergen_warnings(dietary_clean, [ing])]
                if matched_ings:
                    reasons.append(f"thường có {', '.join(matched_ings[:3])}")
            # 2. Đối chiếu allergen_tags
            if not reasons:
                for tag in allergen_tags:
                    kws = _ALLERGEN_TAG_MAP.get(tag, ())
                    if any(f" {k} " in dietary_norm for k in kws):
                        if ingredients:
                            reasons.append(f"thường chứa {', '.join(ingredients[:3])}")
                        else:
                            reasons.append(f"thuộc nhóm {tag}")
                        break
            if reasons:
                allergen_hits.append((food, reasons[0]))

        # Kiểm tra thói quen/bệnh lý từ habit_tags
        relevant_conds = declared & _RELEVANT_HABIT_CONDITIONS
        if relevant_conds and habit_tags:
            if "high_sodium" in habit_tags and (declared & {"cardiovascular", "hypertension", "stroke"}):
                codes = sorted(declared & {"cardiovascular", "hypertension", "stroke"})
                habit_hits.append((food, codes, "món thường đậm gia vị / nhiều muối"))
            elif ("high_sugar" in habit_tags) and "metabolic" in declared:
                habit_hits.append((food, ["metabolic"], "món dễ chứa nhiều đường / tinh bột nhanh"))
            elif "high_saturated_fat" in habit_tags and "cardiovascular" in declared:
                habit_hits.append((food, ["cardiovascular"], "món thường chứa nhiều chất béo bão hòa"))

    return allergen_hits, habit_hits


async def _learn_dishes_via_llm(foods: list[str]) -> tuple[dict[str, dict[str, Any]], list[dict]]:
    """Gọi LLM trích xuất nguyên liệu món mới, đồng thời tương thích format test cũ nếu cần."""
    if not foods or not has_llm_credentials():
        return {}, []

    human_prompt = f"Danh sách món ăn cần phân tích nguyên liệu: {json.dumps(foods, ensure_ascii=False)}"
    try:
        llm = build_chat_llm(temperature=0.0)
        resp = await asyncio.wait_for(
            llm.ainvoke([SystemMessage(content=_SYSTEM_PROMPT), HumanMessage(content=human_prompt)]),
            timeout=_AI_TIMEOUT_SECONDS,
        )
        raw_text = str(getattr(resp, "content", "") or "")
        payload = _extract_json_object(raw_text)
    except Exception as exc:
        logger.debug("AI dish learning skipped (%s)", type(exc).__name__)
        return {}, []

    allowed = set(foods)
    learned: dict[str, dict[str, Any]] = {}
    dishes_raw = payload.get("dishes")
    if isinstance(dishes_raw, list):
        for entry in dishes_raw:
            if not isinstance(entry, dict):
                continue
            food = str(entry.get("food") or "").strip()
            if not food or food not in allowed:
                continue
            learned[food] = {
                "display_name": food,
                "ingredients": [str(x).strip() for x in (entry.get("ingredients") or []) if str(x).strip()],
                "allergen_tags": [str(x).strip().lower() for x in (entry.get("allergen_tags") or []) if str(x).strip()],
                "habit_tags": [str(x).strip().lower() for x in (entry.get("habit_tags") or []) if str(x).strip()],
            }
        return learned, []

    # Tương thích format legacy `allergen_suspects` / `habit_suspects` (trong mock tests)
    legacy_out: list[dict] = []
    if isinstance(payload.get("allergen_suspects"), list) or isinstance(payload.get("habit_suspects"), list):
        for entry in payload.get("allergen_suspects") or []:
            if isinstance(entry, dict):
                food = str(entry.get("food") or "").strip()
                reason = str(entry.get("reason") or "").strip().rstrip(".")
                if food in allowed:
                    learned[food] = {
                        "display_name": food,
                        "ingredients": [reason] if reason else [],
                        "allergen_tags": [],
                        "habit_tags": [],
                    }
                    legacy_out.append({"type": "allergy", "food": food, "reason": reason})
        for entry in payload.get("habit_suspects") or []:
            if isinstance(entry, dict):
                food = str(entry.get("food") or "").strip()
                code = str(entry.get("code") or "").strip()
                reason = str(entry.get("reason") or "").strip().rstrip(".")
                if food in allowed:
                    legacy_out.append({"type": "habit", "food": food, "code": code, "reason": reason})
    return learned, legacy_out


async def analyze_hidden_meal_risks(
    dietary_restrictions: str | None,
    conditions: Iterable[str],
    food_names: Iterable[str],
    *,
    db: AsyncSession | None = None,
) -> list[dict]:
    """Adaptive 3 tầng: đọc `dish_safety_cache` DB -> quét `BAAI/bge-m3` -> gọi LLM học món mới."""
    dietary_clean = (dietary_restrictions or "").strip()
    declared = declared_conditions(conditions)
    declared_set = set(declared)
    foods = [f.strip() for f in dict.fromkeys(food_names) if f and f.strip()]
    if not foods:
        return []
    if not dietary_clean and not (declared_set & _RELEVANT_HABIT_CONDITIONS):
        return []

    cache_key = (
        dietary_clean.lower(),
        tuple(sorted(declared_set)),
        tuple(sorted(foods)),
    )
    if cache_key in _RISK_CACHE:
        _RISK_CACHE.move_to_end(cache_key)
        return [dict(w) for w in _RISK_CACHE[cache_key]]

    # 1. Đọc món đã học từ PostgreSQL / RAM cache
    cached_knowledge = await _load_cached_dishes(db, foods)
    unlearned_foods = [f for f in foods if f not in cached_knowledge]

    # 2. Nếu có món chưa từng học -> gọi LLM trích nguyên liệu & lưu vĩnh viễn cho các lần sau
    legacy_hits: list[dict] = []
    if unlearned_foods:
        learned, legacy_hits = await _learn_dishes_via_llm(unlearned_foods)
        if learned and not legacy_hits:
            await _persist_learned_dishes(db, learned)
            cached_knowledge.update(learned)
        elif learned and legacy_hits:
            # Mock legacy format: chỉ cache phần risk response ở _RISK_CACHE
            pass

    allergen_hits, habit_hits = _evaluate_dish_knowledge(dietary_clean, declared_set, cached_knowledge)

    # 3. Tầng BAAI/bge-m3 cho các món vẫn chưa khớp qua DB/LLM (hoặc khi tắt/thiếu API key LLM)
    already_allergy_foods = {f for f, _ in allergen_hits} | {
        h["food"] for h in legacy_hits if h["type"] == "allergy"
    }
    remaining_for_bge = [f for f in foods if f not in already_allergy_foods]
    if dietary_clean and remaining_for_bge:
        bge_hits = _semantic_bge_matches(dietary_clean, remaining_for_bge)
        allergen_hits.extend(bge_hits)

    # Hợp nhất legacy mock hits (nếu test mock trả về format cũ)
    for h in legacy_hits:
        if h["type"] == "allergy" and dietary_clean and h["food"] not in {f for f, _ in allergen_hits}:
            allergen_hits.append((h["food"], h["reason"]))
        elif h["type"] == "habit" and (declared_set & _RELEVANT_HABIT_CONDITIONS):
            code = h["code"] if h["code"] in _ALLOWED_HABIT_CODES and h["code"] in declared_set else None
            habit_hits.append((h["food"], [code] if code else sorted(declared_set & _RELEVANT_HABIT_CONDITIONS), h["reason"]))

    out: list[dict] = []
    if allergen_hits and dietary_clean:
        items_txt = [f"{f} ({r})" if r else f for f, r in allergen_hits]
        preview = "; ".join(items_txt[:3]) + ("..." if len(items_txt) > 3 else "")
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

    if habit_hits and (declared_set & _RELEVANT_HABIT_CONDITIONS):
        habit_txt = [f"{f} ({r})" if r else f for f, _, r in habit_hits]
        hit_codes: list[str] = []
        for _, codes, _ in habit_hits:
            for c in codes:
                if c not in hit_codes:
                    hit_codes.append(c)
        preview = "; ".join(habit_txt[:3])
        out.append({
            "id": "ai_habit_suspect",
            "domain": "nutrition",
            "codes": hit_codes or sorted(declared_set & _RELEVANT_HABIT_CONDITIONS),
            "message": (
                f"Cảnh báo AI — món ăn hôm nay có thể cần lưu ý với bệnh lý của bạn: {preview}; "
                "hãy cân đối khẩu phần và hỏi bác sĩ nếu cần"
            ),
            "source": DESIGN_RULE,
            "source_short": "Phân tích AI FitAI",
            "source_url": None,
        })

    # Chỉ lưu vào _RISK_CACHE nếu đã học được hoặc không bị lỗi mạng lúc còn món chưa học
    if not unlearned_foods or cached_knowledge or legacy_hits:
        _RISK_CACHE[cache_key] = [dict(w) for w in out]
        if len(_RISK_CACHE) > _CACHE_MAX:
            _RISK_CACHE.popitem(last=False)

    return out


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
    db: AsyncSession | None = None,
) -> list[dict]:
    """Hợp nhất cảnh báo rule-based với BGE-M3 + DB dish_safety_cache + AI cho món chưa khớp từ khoá."""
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
        db=db,
    )
    if not ai_warnings:
        return merged

    existing_ids = {w["id"] for w in merged}
    new_ai = [w for w in ai_warnings if w["id"] not in existing_ids]
    if not new_ai:
        return merged

    allergy_ai = [w for w in new_ai if w["id"] == "ai_allergy_suspect"]
    other_ai = [w for w in new_ai if w["id"] != "ai_allergy_suspect"]
    return [*allergy_ai, *merged, *other_ai]
