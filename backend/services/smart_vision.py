"""Nhận diện món ăn từ ảnh bằng Gemini Vision và đối chiếu bảng thực phẩm FitAI.

Luồng xử lý:
1. Gửi ảnh (base64) tới `gemini-2.5-flash` yêu cầu trả JSON các món ăn + ước lượng gram.
2. Tra cứu từng món qua `services.foods.lookup.search_foods` để lấy `food_id` và tính
   calo/macro chính xác từ bảng `foods` (không dùng số calo do LLM tự đoán).
3. Nếu một món chưa có trong bảng `foods`, vẫn trả về tên món + gram với `matched=False`
   để thông báo rõ cho người dùng.
"""
from __future__ import annotations

import base64
import json
import logging
import math
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Literal

from langchain_core.messages import HumanMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from services.ai_agents.llm_factory import OpenRouterChatModel
from models.body_metric import MAX_WEIGHT_KG, MIN_WEIGHT_KG
from models.food import Food
from models.meal_log import MAX_MEAL_GRAMS, MealType
from services.foods.lookup import (
    FoodLookupError,
    FoodQueryError,
    resolve_best_food,
    search_foods,
)
from services.meals import snapshot

logger = logging.getLogger(__name__)

VN_OFFSET = timedelta(hours=7)
_JSON_BLOCK_RE = re.compile(r"\{.*\}", re.DOTALL)

VISION_PROMPT = """Bạn là chuyên gia dinh dưỡng & theo dõi sức khoẻ FitAI. Trước tiên, hãy TỰ PHÂN BIỆT bức ảnh này thuộc loại nào trong 4 loại sau:
1. `"nutrition_label"`: Ảnh chụp BẢNG THÀNH PHẦN DINH DƯỠNG (Nutrition Facts / Giá trị dinh dưỡng / Thông tin dinh dưỡng trên bao bì hộp sữa, gói snack, thanh protein, chai nước, túi thực phẩm...).
2. `"weight_scale"`: Ảnh chụp CÁI CÂN sức khoẻ (màn hình LED cân điện tử hoặc mặt kim cân cơ học hiển thị số cân nặng kg hoặc lb).
3. `"dish"`: Ảnh chụp món ăn / thức ăn / đồ uống thực tế (bát cơm, phở, bún, thịt, cá, rau, hoa quả, ly đồ uống...).
4. `"non_food"`: Ảnh không thuộc 3 loại trên.

Trả về DUY NHẤT một JSON hợp lệ (không thêm markdown hay giải thích ngoài JSON):

- Nếu là `"nutrition_label"`, trả về:
{
  "photo_type": "nutrition_label",
  "nutrition_label": {
    "product_name": "tên sản phẩm nhìn thấy trên bao bì/nhãn (vd: Sữa tươi ít đường) hoặc 'Sản phẩm từ nhãn dinh dưỡng'",
    "serving_size_text": "mô tả khẩu phần in trên bảng (vd: '100 ml', '1 hộp 180 ml', '1 gói 30 g')",
    "serving_grams": 100,
    "energy_kcal": 62.0,
    "protein_g": 3.0,
    "fat_g": 3.2,
    "carb_g": 4.8,
    "fiber_g": null
  },
  "scale_reading": null,
  "items": [],
  "notes": "tóm tắt ngắn gọn 1 câu về nhãn dinh dưỡng đọc được"
}

- Nếu là `"weight_scale"`, trả về:
{
  "photo_type": "weight_scale",
  "scale_reading": {
    "value": 64.5,
    "unit": "kg"
  },
  "nutrition_label": null,
  "items": [],
  "notes": "Đọc số hiển thị trên mặt cân (ghi rõ đơn vị kg hoặc lb)"
}

- Nếu là `"dish"`, trả về:
{
  "photo_type": "dish",
  "nutrition_label": null,
  "scale_reading": null,
  "items": [
    {
      "query_vi": "tên thực phẩm tiếng Việt ngắn gọn 1-4 từ để tra từ điển (vd: cơm trắng, ức gà, trứng gà, thịt bò, phở bò, rau muống, cá hồi, bánh mì)",
      "display_name": "mô tả ngắn món ăn trên ảnh (vd: 1 bát cơm trắng)",
      "estimated_grams": 150
    }
  ],
  "notes": "nhận xét ngắn 1 câu về bữa ăn"
}

- Nếu là `"non_food"`, trả về:
{
  "photo_type": "non_food",
  "nutrition_label": null,
  "scale_reading": null,
  "items": [],
  "notes": "Giải thích ngắn gọn ảnh không chứa món ăn, bảng dinh dưỡng hay mặt cân."
}

Quy tắc quan trọng:
- Với `"nutrition_label"`: đọc CHÍNH XÁC các số in trên bảng ứng với khẩu phần `serving_grams` (g hoặc ml). Nếu nhãn dùng kJ mà không có kcal thì đổi kJ / 4.184 sang kcal. Chỉ số nào không in trên nhãn thì để `null` (tuyệt đối không bịa).
- Với `"weight_scale"`: chỉ đặt `"weight_scale"` khi thực sự nhìn thấy mặt cân hiển thị số rõ ràng; `unit` là `"kg"` hoặc `"lb"`. Nếu không đọc được số cân, trả `"non_food"`.
- Với `"dish"`: tách các thành phần chính nếu là đĩa nhiều món; `estimated_grams` là số nguyên dương tối đa 3000.
"""

PHOTO_ACCURACY_DISCLAIMER = (
    "Do hình ảnh được cung cấp là hình ảnh 2D nên độ chính xác chỉ ở mức tương đối, "
    "vì vậy xin bạn hãy kiểm tra kỹ thông tin trước khi log."
)
LABEL_ACCURACY_DISCLAIMER = (
    "Số liệu được trích xuất từ ảnh bảng Nutrition Facts trên bao bì. "
    "Xin bạn kiểm tra lại khẩu phần và các con số trước khi lưu vào nhật ký."
)
SCALE_ACCURACY_DISCLAIMER = (
    "Số cân nặng được đọc tự động từ ảnh mặt cân. "
    "Xin bạn kiểm tra lại đúng con số trước khi cập nhật."
)

LB_TO_KG = 0.45359237

PhotoType = Literal["dish", "nutrition_label", "weight_scale", "non_food"]


@dataclass
class ScaleReadingInfo:
    weight_kg: float
    raw_value: float
    unit: Literal["kg", "lb"] = "kg"


@dataclass
class NutritionLabelInfo:
    product_name: str
    serving_size_text: str
    serving_grams: float
    energy_kcal: float | None = None
    protein_g: float | None = None
    fat_g: float | None = None
    carb_g: float | None = None
    fiber_g: float | None = None


@dataclass
class DetectedFoodItem:
    display_name: str
    query_vi: str
    grams: float
    matched: bool
    food_id: int | None = None
    food_name_vi: str | None = None
    energy_kcal: float | None = None
    protein_g: float | None = None
    fat_g: float | None = None
    carb_g: float | None = None
    note: str | None = None


@dataclass
class VisionMealResult:
    meal_type: MealType
    items: list[DetectedFoodItem] = field(default_factory=list)
    notes: str = ""
    disclaimer: str = PHOTO_ACCURACY_DISCLAIMER
    photo_type: PhotoType = "dish"
    nutrition_label: NutritionLabelInfo | None = None
    scale_reading: ScaleReadingInfo | None = None

    @property
    def matched_items(self) -> list[DetectedFoodItem]:
        return [i for i in self.items if i.matched and i.food_id is not None]

    @property
    def total_kcal(self) -> float:
        return round(sum(i.energy_kcal or 0.0 for i in self.matched_items), 1)

    @property
    def total_protein_g(self) -> float:
        return round(sum(i.protein_g or 0.0 for i in self.matched_items), 1)

    @property
    def total_fat_g(self) -> float:
        return round(sum(i.fat_g or 0.0 for i in self.matched_items), 1)

    @property
    def total_carb_g(self) -> float:
        return round(sum(i.carb_g or 0.0 for i in self.matched_items), 1)


def infer_meal_type_vn(now_utc: datetime | None = None) -> MealType:
    """Suy đoán bữa ăn theo giờ Việt Nam hiện tại."""
    vn_now = (now_utc or datetime.now(timezone.utc)) + VN_OFFSET
    hour = vn_now.hour + vn_now.minute / 60.0
    if hour < 10.5:
        return MealType.SANG
    if hour < 14.5:
        return MealType.TRUA
    if hour < 17.5:
        return MealType.PHU
    return MealType.TOI


def _extract_json_payload(raw_text: str) -> dict:
    text = raw_text.strip()
    match = _JSON_BLOCK_RE.search(text)
    if not match:
        return {"items": [], "notes": "Không đọc được JSON từ phản hồi nhận diện ảnh."}
    try:
        data = json.loads(match.group(0))
        return data if isinstance(data, dict) else {"items": [], "notes": ""}
    except json.JSONDecodeError:
        logger.warning("Vision JSON decode failed")
        return {"items": [], "notes": "Không phân tích được kết quả nhận diện ảnh."}


def _safe_non_neg_float(raw_value: object, *, maximum: float) -> float | None:
    if raw_value is None or raw_value == "":
        return None
    try:
        val = float(raw_value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(val) or val < 0:
        return None
    return round(min(val, maximum), 1)


def _parse_nutrition_label(raw_label: object) -> NutritionLabelInfo | None:
    if not isinstance(raw_label, dict):
        return None
    product_name = str(raw_label.get("product_name") or "").strip() or "Sản phẩm từ nhãn dinh dưỡng"
    serving_text = str(raw_label.get("serving_size_text") or "").strip()
    serving_grams = _safe_non_neg_float(raw_label.get("serving_grams"), maximum=float(MAX_MEAL_GRAMS))
    if serving_grams is None or serving_grams <= 0:
        serving_grams = 100.0
    if not serving_text:
        serving_text = f"{serving_grams:g} g"
    return NutritionLabelInfo(
        product_name=product_name[:200],
        serving_size_text=serving_text[:80],
        serving_grams=serving_grams,
        energy_kcal=_safe_non_neg_float(raw_label.get("energy_kcal"), maximum=10000.0),
        protein_g=_safe_non_neg_float(raw_label.get("protein_g"), maximum=float(MAX_MEAL_GRAMS)),
        fat_g=_safe_non_neg_float(raw_label.get("fat_g"), maximum=float(MAX_MEAL_GRAMS)),
        carb_g=_safe_non_neg_float(raw_label.get("carb_g"), maximum=float(MAX_MEAL_GRAMS)),
        fiber_g=_safe_non_neg_float(raw_label.get("fiber_g"), maximum=float(MAX_MEAL_GRAMS)),
    )


def _parse_scale_reading(raw_scale: object) -> ScaleReadingInfo | None:
    if not isinstance(raw_scale, dict):
        return None
    raw_val = _safe_non_neg_float(raw_scale.get("value"), maximum=1000.0)
    if raw_val is None or raw_val <= 0:
        return None
    raw_unit = str(raw_scale.get("unit") or "kg").strip().lower()
    unit: Literal["kg", "lb"] = "lb" if raw_unit in ("lb", "lbs", "pound", "pounds") else "kg"
    weight_kg = round(raw_val * LB_TO_KG, 1) if unit == "lb" else round(raw_val, 1)
    if weight_kg < MIN_WEIGHT_KG or weight_kg > MAX_WEIGHT_KG:
        return None
    return ScaleReadingInfo(weight_kg=weight_kg, raw_value=raw_val, unit=unit)


def _mv(attr: str):
    """Lấy symbol qua module services.meal_vision để hỗ trợ test patch trên services.meal_vision.*."""
    import sys
    mod = sys.modules.get("services.meal_vision")
    return getattr(mod, attr) if mod is not None and hasattr(mod, attr) else globals()[attr]


async def _resolve_food_match(db: AsyncSession, query_vi: str) -> tuple[Food | None, str | None]:
    """Tra cứu một món ăn trong bảng foods; xử lý trường hợp đa nghĩa hoặc nguyên liệu sống."""
    try:
        return await resolve_best_food(db, query_vi, search_fn=_mv("search_foods"))
    except (FoodQueryError, FoodLookupError):
        return None, None


async def analyze_meal_photo(
    db: AsyncSession,
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    caption: str | None = None,
) -> VisionMealResult:
    """Nhận diện ảnh món ăn bằng Gemini Vision rồi đối chiếu dinh dưỡng từ PostgreSQL."""
    cfg = _mv("settings")
    if cfg.LLM_PROVIDER.strip().lower() == "openrouter":
        if not cfg.OPENROUTER_API_KEY:
            raise RuntimeError("Thiếu OPENROUTER_API_KEY để nhận diện ảnh.")
        llm = _mv("OpenRouterChatModel")(temperature=0.1)
    else:
        if not cfg.GOOGLE_API_KEY:
            raise RuntimeError("Thiếu GOOGLE_API_KEY để nhận diện ảnh.")
        llm = _mv("ChatGoogleGenerativeAI")(
            model=cfg.GEMINI_MODEL,
            google_api_key=cfg.GOOGLE_API_KEY,
            temperature=0.1,
        )

    b64_image = base64.b64encode(image_bytes).decode("ascii")
    prompt_text = VISION_PROMPT
    if caption and caption.strip():
        prompt_text += f"\nGhi chú thêm của người dùng về ảnh: {caption.strip()}"

    message = HumanMessage(
        content=[
            {"type": "text", "text": prompt_text},
            {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64_image}"}},
        ]
    )
    response = await llm.ainvoke([message])
    raw_content = response.content if isinstance(response.content, str) else str(response.content)
    payload = _extract_json_payload(raw_content)

    meal_type = infer_meal_type_vn()
    notes = str(payload.get("notes") or "").strip()
    raw_type = str(payload.get("photo_type") or "").strip().lower()
    raw_label = payload.get("nutrition_label")
    raw_scale = payload.get("scale_reading")

    if raw_type == "weight_scale" or (raw_type == "" and isinstance(raw_scale, dict)):
        scale_info = _parse_scale_reading(raw_scale)
        if scale_info is not None:
            return VisionMealResult(
                meal_type=meal_type,
                items=[],
                notes=notes,
                disclaimer=SCALE_ACCURACY_DISCLAIMER,
                photo_type="weight_scale",
                scale_reading=scale_info,
            )

    if raw_type == "nutrition_label" or (raw_type == "" and isinstance(raw_label, dict)):
        label = _parse_nutrition_label(raw_label)
        if label is not None:
            return VisionMealResult(
                meal_type=meal_type,
                items=[],
                notes=notes,
                disclaimer=LABEL_ACCURACY_DISCLAIMER,
                photo_type="nutrition_label",
                nutrition_label=label,
            )

    if raw_type == "non_food":
        return VisionMealResult(
            meal_type=meal_type,
            items=[],
            notes=notes or "Ảnh không phải món ăn hoặc bảng thành phần dinh dưỡng.",
            disclaimer="",
            photo_type="non_food",
            nutrition_label=None,
        )

    items: list[DetectedFoodItem] = []

    for raw_item in payload.get("items") or []:
        if not isinstance(raw_item, dict):
            continue
        query_vi = str(raw_item.get("query_vi") or raw_item.get("display_name") or "").strip()
        display_name = str(raw_item.get("display_name") or query_vi).strip()
        if not query_vi:
            continue
        try:
            grams = float(raw_item.get("estimated_grams") or 100)
        except (TypeError, ValueError):
            grams = 100.0
        grams = max(10.0, min(grams, float(MAX_MEAL_GRAMS)))

        food, note = await _resolve_food_match(db, query_vi)
        if food is None:
            items.append(
                DetectedFoodItem(
                    display_name=display_name,
                    query_vi=query_vi,
                    grams=round(grams, 1),
                    matched=False,
                    note="Chưa tìm thấy món khớp trong từ điển thực phẩm",
                )
            )
            continue

        macros = snapshot(food, grams)
        items.append(
            DetectedFoodItem(
                display_name=display_name,
                query_vi=query_vi,
                grams=round(grams, 1),
                matched=True,
                food_id=food.id,
                food_name_vi=food.name_vi,
                energy_kcal=macros["energy_kcal"],
                protein_g=macros["protein_g"],
                fat_g=macros["fat_g"],
                carb_g=macros["carb_g"],
                note=note,
            )
        )

    return VisionMealResult(
        meal_type=meal_type,
        items=items,
        notes=notes,
        photo_type="dish" if items else "non_food",
    )

