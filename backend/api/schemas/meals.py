"""Pydantic schemas cho tìm thực phẩm và nhật ký bữa ăn (FR9)."""
import uuid
from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator, model_validator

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
    match: Literal["exact", "partial", "suggestion", "browse"] = Field(
        description="browse = mục trong danh mục (GET /foods/browse), không phải kết quả tìm theo tên")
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


class FoodGroupOut(BaseModel):
    name: str
    count: int = Field(description="Số mục trong nhóm (mọi nguồn)")


class FoodBrowseOut(BaseModel):
    """Một trang danh mục thực phẩm. Tìm theo tên dùng GET /foods (không có q ở đây)."""
    group: Optional[str] = Field(None, description="Nhóm đang lọc; None = mọi nhóm")
    page: int
    page_size: int
    total: int = Field(description="Tổng số mục khớp bộ lọc")
    has_more: bool
    items: list[FoodSearchItem]
    groups: list[FoodGroupOut] = Field(description="Mọi nhóm thực phẩm, theo thứ tự mã nhóm")


class MealCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    food_id: int
    grams: float = Field(gt=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False, description=GRAMS_DESCRIPTION)
    meal_type: MealType
    eaten_on: Optional[date] = Field(None, description="Mặc định: hôm nay theo giờ Việt Nam (UTC+7)")


class LabelNutrientsIn(BaseModel):
    """Số liệu in trên nhãn theo `basis` (trên 100 g/ml hoặc trên một khẩu phần). None = nhãn không in (không phải
    0). Năng lượng bắt buộc. Carb là số in trên nhãn (có thể gồm xơ)."""
    model_config = ConfigDict(extra="forbid")

    energy_kcal: float = Field(ge=0, allow_inf_nan=False, description="kcal (nhãn chỉ có kJ: client/H3 đã đổi)")
    protein_g: Optional[float] = Field(None, ge=0, allow_inf_nan=False)
    fat_g: Optional[float] = Field(None, ge=0, allow_inf_nan=False)
    carb_g: Optional[float] = Field(None, ge=0, allow_inf_nan=False, description="Carb theo nhãn, có thể gồm xơ")
    fiber_g: Optional[float] = Field(None, ge=0, allow_inf_nan=False)


class LabelMealCreate(BaseModel):
    """Lưu món từ nhãn dinh dưỡng bao bì (người dùng đã xem và sửa). Server quy đổi ra trên 100 g/ml và TỰ TÍNH số
    liệu của phần ăn theo `grams`; client không gửi kcal/macro của phần ăn."""
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200, description="Tên sản phẩm")
    unit: Literal["g", "ml"] = Field(description="Đơn vị của grams và của khẩu phần trên nhãn")
    serving_text: Optional[str] = Field(None, max_length=80, description='Khẩu phần in trên nhãn, vd. "1 hộp 180 ml"')
    serving_amount: Optional[float] = Field(None, gt=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False,
                                            description="Số g/ml của một khẩu phần (bắt buộc khi basis = per_serving)")
    basis: Literal["per_100", "per_serving"] = Field(description="Số liệu là trên 100 g/ml hay trên một khẩu phần")
    nutrients: LabelNutrientsIn
    grams: float = Field(gt=0, le=MAX_MEAL_GRAMS, allow_inf_nan=False,
                         description="Lượng ăn theo unit (g hoặc ml), 0 < grams ≤ 5000")
    meal_type: MealType
    eaten_on: Optional[date] = Field(None, description="Mặc định: hôm nay theo giờ Việt Nam (UTC+7)")

    @field_validator("name", "serving_text")
    @classmethod
    def strip_text(cls, v: Optional[str], info):
        if v is None:
            return v
        v = " ".join(v.split())
        if info.field_name == "name" and not any(ch.isalpha() for ch in v):
            raise ValueError("Tên sản phẩm phải có chữ")
        return v or None

    @model_validator(mode="after")
    def serving_needed(self):
        if self.basis == "per_serving" and self.serving_amount is None:
            raise ValueError("basis = per_serving cần serving_amount (số g/ml của một khẩu phần)")
        return self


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


class MealOut(Nutrients):
    """Một mục nhật ký. Món từ nhãn dinh dưỡng (source = label): food_id None, food_name là tên sản phẩm theo nhãn,
    grams tính theo unit (g hoặc ml)."""
    id: uuid.UUID
    food_id: Optional[int] = Field(None, description="None = món ghi từ nhãn dinh dưỡng (không thuộc bảng foods)")
    food_name: str
    refuse_pct: Optional[float] = None
    eaten_on: date
    meal_type: MealType
    grams: float = Field(description="Lượng ăn theo unit (g; món từ nhãn có thể là ml)")
    created_at: datetime
    source: Literal["catalog", "label"] = Field("catalog", description="catalog = bảng foods; label = nhãn bao bì")
    unit: Literal["g", "ml"] = "g"
    serving_text: Optional[str] = Field(None, description="Khẩu phần in trên nhãn (chỉ món từ nhãn)")
    carb_note: Optional[str] = Field(None, description="Chỉ món từ nhãn: carb theo nhãn, có thể gồm xơ")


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
    carb_note: str = Field(description="Carb đã ăn lấy từ cột glucid của nguồn, không gồm xơ; có món từ nhãn thì "
                                       "thêm câu carb theo nhãn có thể gồm xơ")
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


class PhotoConsentIn(BaseModel):
    """Đồng ý gửi ảnh bữa ăn tới nhà cung cấp mô hình. Chỉ nhận đúng `true`; rút lại dùng DELETE."""
    model_config = ConfigDict(extra="forbid")

    consent: StrictBool

    @field_validator("consent")
    @classmethod
    def must_be_true(cls, v: bool) -> bool:
        if v is not True:
            raise ValueError("Gửi consent=true để đồng ý; rút lại đồng ý dùng DELETE.")
        return v


class PhotoScanStatusOut(BaseModel):
    """Trạng thái quét ảnh của người dùng hiện tại (đồng ý, lượt còn lại, giới hạn) kèm câu thông báo hiển thị."""
    consented: bool
    consented_at: Optional[datetime] = None
    provider: str = Field(description="Nhà cung cấp mô hình nhận ảnh")
    notice: str = Field(description="Câu thông báo trước khi quét (web và app hiện nguyên văn)")
    daily_limit: int = Field(description="Số lượt mỗi ngày (giờ Việt Nam); 0 = chức năng đang tắt")
    used_today: int
    remaining_today: int
    max_bytes: int = Field(description="Kích thước ảnh tải lên tối đa (byte)")
    accepted_types: list[str]


class PhotoItemOut(BaseModel):
    """Một thành phần mô hình thấy trong ảnh, đã ghép với bảng thực phẩm. CHƯA ghi: người dùng xem, đổi mục, sửa số
    gam rồi tự lưu qua POST /meals."""
    name: str = Field(description="Tên chung mô hình đọc (vd. 'sườn')")
    cooking: Optional[str] = Field(None, description="Cách nấu mô hình NHÌN THẤY; 'không rõ' / None = không chắc")
    display_name: str = Field(description="Phần ăn nhìn thấy (vd. '1 miếng') hoặc khẩu phần mặc định")
    query: str = Field(description="Tên dùng để tra bảng thực phẩm (tên chung + cách nấu nhìn thấy)")
    estimated_grams: int = Field(description="Số gam ƯỚC LƯỢNG (10–5000); người dùng phải xem và sửa")
    grams_source: Literal["model", "default"] = Field(
        description="model = mô hình ước từ ảnh 2D; default = khẩu phần mặc định của FitAI (ước lượng của nhóm)")
    status: Literal["match", "choose", "raw_only", "not_found"] = Field(
        description="match = đã chọn sẵn một mục (pick_reason); choose = phải chọn (từ nhiều nghĩa / mục ngang nhau); "
                    "raw_only = bảng chỉ có dạng sống / không phải dạng đã nấu; not_found = chưa có trong dữ liệu")
    pick_reason: Optional[Literal["exact", "ranked"]] = Field(
        None, description="exact = đúng tên / từ khoá đã duyệt; ranked = đứng đầu theo thứ tự ưu tiên (đúng tên, "
                          "dạng đã nấu, VN 2007 → USDA → quản trị viên nhập, mục gần đúng cuối)")
    approximate: bool = Field(False, description="Mục đã chọn chỉ gần đúng (xem approx_label)")
    approx_label: Optional[str] = Field(
        None, description="Nhãn gần đúng hiển thị: 'gần đúng: loài khác' (USDA khác loài), 'gần đúng: chưa ngâm' (đồ chua)")
    side: bool = Field(False, description="Phần ăn kèm được TÍNH (đồ chua / mỡ hành / hành lá); khẩu phần mặc định là "
                                          "ước lượng của nhóm")
    food: Optional[FoodSearchItem] = Field(None, description="Mục đã chọn sẵn (chỉ khi status = match)")
    options: list[FoodSearchItem] = Field(
        default_factory=list, description="Mục khác cho nút Đổi / để chọn; is_suggestion = thực phẩm KHÁC (gần giống), "
                                          "không hiện mặc định")
    note: Optional[str] = None


class PhotoDishOption(BaseModel):
    """Món gộp quản trị viên đã nhập khớp tên món: ghi cả món thay cho các thành phần (người dùng tự chọn)."""
    food: FoodSearchItem
    serving_label: Optional[str] = Field(None, description="Khẩu phần ghi trong tên, vd. '1 đĩa ≈ 400 g'")
    serving_grams: Optional[float] = Field(None, description="Số gam của khẩu phần đó (giả định của người nhập)")


class LabelNutrientsOut(BaseModel):
    """Số liệu đọc từ nhãn theo `basis`; None = không in / không đọc được / vượt mức (đã bỏ trống)."""
    energy_kcal: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    carb_g: Optional[float] = Field(None, description="Carb theo nhãn, có thể gồm xơ")
    fiber_g: Optional[float] = None


class LabelAnalysisOut(BaseModel):
    """Kết quả đọc nhãn cho biểu mẫu xác nhận (CHƯA ghi). Lưu qua POST /meals/from-label sau khi người dùng xem và
    sửa. Mọi câu hiển thị (notes, warnings, disclaimer) do backend trả để web và app giống nhau."""
    product_name: Optional[str] = Field(
        None, description="Tên sản phẩm thật; không thấy thì tiêu đề bảng dinh dưỡng (khi đó 'name' trong "
                          "uncertain_fields); không có cả hai thì None")
    unit: Literal["g", "ml"]
    serving_text: Optional[str] = None
    serving_amount: Optional[float] = Field(None, description="Số g/ml của một khẩu phần theo nhãn")
    basis: Literal["per_100", "per_serving"] = Field(
        description="per_100 = nutrients trên 100 g/ml (nhãn có cột trên 100); per_serving = NGUYÊN số in theo một "
                    "khẩu phần serving_amount g/ml (nhãn chỉ có cột khẩu phần; serving_amount có thể thiếu)")
    nutrients: LabelNutrientsOut
    energy_from_kj: bool = Field(description="Năng lượng đã đổi từ kJ (chia 4,184)")
    needs_serving_amount: bool = Field(description="basis per_serving mà thiếu serving_amount: phải nhập số g/ml "
                                                   "của một khẩu phần trước khi lưu")
    uncertain_fields: list[str] = Field(default_factory=list,
                                        description="Trường đọc chưa chắc (tô vàng): energy_kcal, protein_g, fat_g, "
                                                    "carb_g, fiber_g, serving_amount, unit, name (tên lấy từ "
                                                    "tiêu đề bảng hoặc trống)")
    warnings: list[str] = Field(default_factory=list, description="Cảnh báo kiểm tra (không chặn việc lưu)")
    notes: list[str] = Field(default_factory=list, description="Ghi chú: carb theo nhãn, ml, đổi từ kJ...")
    disclaimer: str
    remaining_today: int


class PhotoAnalysisOut(BaseModel):
    photo_type: Literal["dish"] = "dish"
    dish_name: Optional[str] = Field(None, description="Tên món mô hình nhận ra (vd. 'cơm tấm sườn')")
    items: list[PhotoItemOut]
    dish_options: list[PhotoDishOption] = Field(default_factory=list)
    extras: list[str] = Field(default_factory=list, description="Đồ ăn kèm nhìn thấy CHƯA tính kcal (nước chấm, gia "
                                                                "vị...); đồ chua / mỡ hành / hành lá thành dòng riêng")
    extras_note: str
    portion_note: str
    disclaimer: str
    remaining_today: int
