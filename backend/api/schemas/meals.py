"""Pydantic schemas cho tìm thực phẩm và nhật ký bữa ăn (FR9)."""
import uuid
from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from api.schemas.profile import HealthWarningOut
from models.meal_log import MAX_MEAL_GRAMS, MealType
from services.foods.preparation import FoodPreparation

GRAMS_DESCRIPTION = "Khối lượng phần ăn được (g), 0 < grams ≤ 5000"


class Nutrients(BaseModel):
    """None = không có số liệu (KHÔNG phải 0)."""
    energy_kcal: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    carb_g: Optional[float] = Field(None, description="Glucid theo nguồn, KHÔNG gồm xơ (celluloza)")
    fiber_g: Optional[float] = None


class FoodSourceInfo(BaseModel):
    code: str = Field(description="VN2007 | USDA_SR_LEGACY_2018 | ADMIN_MANUAL")
    label: str = Field(description="Nhãn ngắn: 'VN 2007' / 'USDA' / 'Quản trị viên nhập'")
    title: str
    ref: str = Field(description="Tham chiếu trong nguồn: mã số (VN2007), fdc_id (USDA) hoặc ADM-xxxxx")
    note: Optional[str] = Field(None, description="Ghi chú nguồn số liệu (chỉ dòng quản trị viên nhập)")


class FoodSearchItem(BaseModel):
    id: int
    code: Optional[int] = Field(None, description="Mã số bảng VN 2007 (None với nguồn khác)")
    name_vi: str
    name_en: Optional[str] = None
    name_original: Optional[str] = Field(None, description="Mô tả gốc trong nguồn (USDA: tiếng Anh)")
    group_name: str
    refuse_pct: Optional[float] = Field(None, description="Tỷ lệ thải bỏ (%); None = không có số liệu")
    source_page: Optional[int] = Field(None, description="Trang PDF (VN 2007)")
    source: FoodSourceInfo
    per_100g: Nutrients = Field(description="Giá trị trên 100 g (VN 2007: phần ăn được)")
    carb_total_g: Optional[float] = Field(None, description="Carbohydrate gốc của nguồn (USDA: gồm xơ)")
    match: Literal["exact", "partial", "suggestion"]
    is_suggestion: bool = Field(description="Gợi ý gần nhất, KHÔNG phải kết quả đúng tên")
    preparation: FoodPreparation = Field(description="unknown = nguồn không ghi rõ trạng thái")
    matched_via: Optional[str] = Field(None, description="Khớp qua từ đồng nghĩa / từ khoá đã duyệt, vd. 'heo → lợn'")
    note: Optional[str] = Field(None, description="Ghi chú của từ khoá đã duyệt (vd. cơm USDA)")


class AmbiguityOption(BaseModel):
    """Lựa chọn khi từ có nhiều nghĩa — KHÔNG kèm số liệu."""
    id: int
    name_vi: str
    group_name: str
    preparation: FoodPreparation
    source_label: str = Field(description="'VN 2007' / 'USDA' / 'Quản trị viên nhập'")


class AmbiguityMeaning(BaseModel):
    label: str
    options: list[AmbiguityOption] = Field(default_factory=list)
    search: Optional[str] = Field(None, description="Cụm cần tìm tiếp khi nghĩa này có nhiều mục")


class Ambiguity(BaseModel):
    term: str
    meanings: list[AmbiguityMeaning]


class RawOnly(BaseModel):
    """Món đã nấu mà bảng chỉ có nguyên liệu sống (vd. cơm → gạo tẻ)."""
    dish: str
    raw_label: str
    note: str


class FoodSearchOut(BaseModel):
    query: str
    status: Literal["ok", "ambiguous", "raw_only"] = "ok"
    items: list[FoodSearchItem]
    ambiguity: Optional[Ambiguity] = None
    raw_only: Optional[RawOnly] = None


class FoodBrowseOut(BaseModel):
    total: int
    page: int
    page_size: int
    groups: list[str]
    items: list[FoodSearchItem]


class MealCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    food_id: int
    grams: float = Field(gt=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False, description=GRAMS_DESCRIPTION)
    meal_type: MealType
    eaten_on: Optional[date] = Field(None, description="Mặc định: hôm nay theo giờ Việt Nam (UTC+7)")


class MealUpdate(BaseModel):
    """Chỉ được sửa grams và meal_type."""
    model_config = ConfigDict(extra="forbid")

    grams: Optional[float] = Field(None, gt=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False, description=GRAMS_DESCRIPTION)
    meal_type: Optional[MealType] = None

    @field_validator("grams", "meal_type", mode="before")
    @classmethod
    def not_null(cls, v):
        if v is None:
            raise ValueError("Không được để trống")
        return v

    @model_validator(mode="after")
    def at_least_one(self):
        if not self.model_fields_set:
            raise ValueError("Cần ít nhất một trường: grams hoặc meal_type")
        return self


class LabelMealCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    food_name: str = Field(min_length=1, max_length=255)
    grams: float = Field(gt=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False, description=GRAMS_DESCRIPTION)
    meal_type: MealType
    eaten_on: Optional[date] = Field(None, description="Mặc định: hôm nay theo giờ Việt Nam (UTC+7)")
    energy_kcal: Optional[float] = Field(None, ge=0, le=10000, allow_inf_nan=False)
    protein_g: Optional[float] = Field(None, ge=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False)
    fat_g: Optional[float] = Field(None, ge=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False)
    carb_g: Optional[float] = Field(None, ge=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False)
    fiber_g: Optional[float] = Field(None, ge=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False)


class MealOut(Nutrients):
    id: uuid.UUID
    food_id: Optional[int] = None
    food_name: str
    refuse_pct: Optional[float] = None
    eaten_on: date
    meal_type: MealType
    grams: float
    created_at: datetime


class DayMealsOut(BaseModel):
    date: date
    meals: dict[MealType, list[MealOut]] = Field(description="Đủ 4 bữa: sang, trua, toi, phu")


class MacroValues(BaseModel):
    energy_kcal: float
    protein_g: float
    fat_g: float
    carb_g: float = Field(description="Glucid theo nguồn, KHÔNG gồm xơ (celluloza)")


class EatenTotals(MacroValues):
    fiber_g: float


class DailySummaryOut(BaseModel):
    date: date
    entries_count: int
    eaten: EatenTotals = Field(description="Chỉ cộng các mục CÓ số liệu")
    incomplete_totals: bool
    incomplete_entries: int = Field(description="Số mục thiếu ít nhất một số liệu")
    missing_by_nutrient: dict[str, int]
    is_complete: bool = Field(description="Hồ sơ đủ để so với mục tiêu")
    missing_fields: list[str]
    target: Optional[MacroValues] = None
    remaining: Optional[MacroValues] = Field(None, description="Mục tiêu − đã ăn (có thể âm)")
    carb_note: str = Field(description="Carb đã ăn lấy từ cột glucid của nguồn, không gồm xơ")
    health_warnings: list[HealthWarningOut] = []


class DetectedFoodItemOut(BaseModel):
    display_name: str
    query_vi: str
    grams: float
    matched: bool
    food_id: Optional[int] = None
    food_name_vi: Optional[str] = None
    energy_kcal: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    carb_g: Optional[float] = None
    note: Optional[str] = None


class NutritionLabelOut(BaseModel):
    product_name: str
    serving_size_text: str
    serving_grams: float
    energy_kcal: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    carb_g: Optional[float] = None
    fiber_g: Optional[float] = None


class ScaleReadingOut(BaseModel):
    weight_kg: float
    raw_value: float
    unit: Literal["kg", "lb"] = "kg"


class AnalyzeMealPhotoOut(BaseModel):
    photo_type: Literal["dish", "nutrition_label", "weight_scale", "non_food"] = "dish"
    meal_type: MealType
    items: list[DetectedFoodItemOut]
    nutrition_label: Optional[NutritionLabelOut] = None
    scale_reading: Optional[ScaleReadingOut] = None
    notes: str = ""
    disclaimer: str
    total_kcal: float
    total_protein_g: float
    total_fat_g: float
    total_carb_g: float
