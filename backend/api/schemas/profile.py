"""Pydantic schemas cho UserProfile."""
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, StrictBool, field_validator, model_validator

from models.profile import (
    EQUIPMENT_CODES,
    MEDICAL_CONDITION_CODES,
    MEDICAL_NOTES_MAX_LENGTH,
    ActivityLevel,
    FitnessGoal,
)
from services.health_rules import health_warnings

# Chặn danh sách quá dài trước khi loại trùng (7 mã hợp lệ; dư nhiều để không chặn nhầm khi gửi trùng)
MEDICAL_CONDITIONS_MAX_ITEMS = 50


class ProfileUpdate(BaseModel):
    """Schema cập nhật hồ sơ — mọi trường đều optional. Trường lạ (vd. role) → 422."""
    model_config = ConfigDict(extra="forbid")

    age: Optional[int] = None
    gender: Optional[str] = None
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    activity_level: Optional[ActivityLevel] = None
    fitness_goal: Optional[FitnessGoal] = None
    dietary_restrictions: Optional[str] = None
    # Bệnh lý tự khai báo. KHÔNG ghi ra log. Không gửi = giữ nguyên; [] = xoá về "không có".
    medical_conditions: Optional[list[str]] = None
    medical_notes: Optional[str] = None
    # Chỉ dùng để kiểm, không lưu giá trị bool; server lưu medical_consent_at.
    medical_consent: Optional[StrictBool] = None
    # Thiết bị tập hiện có ở nhà hoặc phòng gym. Không gửi = giữ nguyên; [] = xoá về trống.
    available_equipment: Optional[list[str]] = None

    @field_validator("available_equipment")
    @classmethod
    def validate_available_equipment(cls, v: Optional[list[str]]) -> list[str]:
        if v is None:
            raise ValueError("available_equipment phải là danh sách")
        if len(v) > 20:
            raise ValueError("Danh sách thiết bị quá dài")
        if any(code not in EQUIPMENT_CODES for code in v):
            raise ValueError("Mã thiết bị tập luyện không hợp lệ")
        return list(dict.fromkeys(v))

    @field_validator("medical_conditions")
    @classmethod
    def validate_medical_conditions(cls, v: Optional[list[str]]) -> list[str]:
        if v is None:
            raise ValueError("medical_conditions phải là danh sách (gửi [] nếu không có bệnh)")
        if len(v) > MEDICAL_CONDITIONS_MAX_ITEMS:
            raise ValueError("Danh sách bệnh lý quá dài")
        # Thông báo lỗi không nhắc lại giá trị người dùng gửi
        if any(code not in MEDICAL_CONDITION_CODES for code in v):
            raise ValueError("Mã bệnh lý không hợp lệ")
        return list(dict.fromkeys(v))  # loại trùng, giữ thứ tự

    @field_validator("medical_notes")
    @classmethod
    def validate_medical_notes(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if len(v) > MEDICAL_NOTES_MAX_LENGTH:
            raise ValueError(f"Ghi chú bệnh lý tối đa {MEDICAL_NOTES_MAX_LENGTH} ký tự")
        return v or None

    @model_validator(mode="after")
    def require_consent_for_conditions(self) -> "ProfileUpdate":
        if self.medical_conditions and self.medical_consent is not True:
            raise ValueError("Cần đồng ý (medical_consent=true) khi khai báo bệnh lý")
        return self

    @field_validator("age")
    @classmethod
    def validate_age(cls, v: Optional[int]) -> Optional[int]:
        if v is not None and not (13 <= v <= 100):
            raise ValueError("Tuổi phải từ 13 đến 100")
        return v

    @field_validator("height_cm")
    @classmethod
    def validate_height(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and not (100.0 <= v <= 250.0):
            raise ValueError("Chiều cao phải từ 100 đến 250 cm")
        return v

    @field_validator("weight_kg")
    @classmethod
    def validate_weight(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and not (20.0 <= v <= 300.0):
            raise ValueError("Cân nặng phải từ 20 đến 300 kg")
        return v

    @field_validator("gender")
    @classmethod
    def validate_gender(cls, v: Optional[str]) -> Optional[str]:
        allowed = {"male", "female", "other"}
        if v is not None and v.lower() not in allowed:
            raise ValueError(f"Giới tính phải là một trong: {allowed}")
        return v.lower() if v else v


class HealthWarningOut(BaseModel):
    """Cảnh báo theo bệnh lý tự khai báo (services/health_rules.py). Không đổi mục tiêu, chỉ là lưu ý chung."""
    id: str
    domain: Literal["nutrition", "training", "general"]
    codes: list[str]                    # các bệnh đã khai báo kích hoạt cảnh báo
    message: str
    source: str                         # chuỗi nguồn, hoặc DESIGN_RULE nếu là quy tắc thiết kế
    source_short: Optional[str] = None  # nhãn ngắn của nguồn; None = quy tắc thiết kế
    source_url: Optional[str] = None


class ProfileOut(BaseModel):
    """Schema trả về hồ sơ người dùng, kèm cờ is_complete."""
    age: Optional[int]
    gender: Optional[str]
    height_cm: Optional[float]
    weight_kg: Optional[float]
    activity_level: Optional[str]
    fitness_goal: Optional[str]
    dietary_restrictions: Optional[str]
    medical_conditions: list[str] = []
    medical_notes: Optional[str] = None
    medical_consent_at: Optional[datetime] = None
    available_equipment: list[str] = []
    health_warnings: list[HealthWarningOut] = []
    is_complete: bool

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm_with_complete(cls, profile: object) -> "ProfileOut":
        """Tạo ProfileOut từ ORM object và tính is_complete."""
        required = ["age", "gender", "height_cm", "weight_kg", "activity_level", "fitness_goal"]
        complete = all(getattr(profile, f, None) is not None for f in required)
        return cls(
            age=profile.age,
            gender=profile.gender,
            height_cm=profile.height_cm,
            weight_kg=profile.weight_kg,
            activity_level=profile.activity_level,
            fitness_goal=profile.fitness_goal,
            dietary_restrictions=profile.dietary_restrictions,
            medical_conditions=list(getattr(profile, "medical_conditions", None) or []),
            medical_notes=getattr(profile, "medical_notes", None),
            medical_consent_at=getattr(profile, "medical_consent_at", None),
            available_equipment=list(getattr(profile, "available_equipment", None) or []),
            health_warnings=health_warnings(getattr(profile, "medical_conditions", None)),
            is_complete=complete,
        )


class HealthMetricReferenceOut(BaseModel):
    """Căn cứ tài liệu của một chỉ số (services/metrics_service.HEALTH_METRICS_REFERENCES)."""
    key: str
    metric: str
    formula: str
    source_title: str
    authors_org: str
    year: int
    identifier: str
    url: str
    notes: str


class BmiBandOut(BaseModel):
    """Một mức của thang BMI: BMI (làm tròn 0,1) thuộc mức khi min ≤ BMI < max; None = không chặn."""
    level: Literal["under", "normal", "risk", "high"]
    label: str
    min: Optional[float] = None
    max: Optional[float] = None


class BmiScaleOut(BaseModel):
    """Thang BMI theo một chuẩn (services.metrics_service.BMI_SCALES), chỉ để hiển thị."""
    key: Literal["asia", "global"]
    name: str
    bands: list[BmiBandOut]


class ProfileMetricsOut(BaseModel):
    """Schema trả về cho endpoint GET /profile/metrics.

    Khi hồ sơ đầy đủ (is_complete=True): trả về đầy đủ các chỉ số tính toán + căn cứ khoa học.
    Khi hồ sơ chưa đủ (is_complete=False): trả về missing_fields và các chỉ số là None.
    """
    is_complete: bool
    missing_fields: list[str] = []
    bmi: Optional[float] = None
    bmi_category: Optional[str] = None
    # Nhãn tham khảo châu Á – Thái Bình Dương (23–24,9 = "Có nguy cơ"), không phải chẩn đoán
    bmi_asia_category: Optional[str] = None
    bmr: Optional[float] = None
    tdee: Optional[float] = None
    target_calories: Optional[int] = None
    calorie_floor_applied: Optional[bool] = None
    protein_g: Optional[int] = None
    fat_g: Optional[int] = None
    carb_g: Optional[int] = None
    health_warnings: list[HealthWarningOut] = []
    # Luôn trả (kể cả hồ sơ chưa đủ); không có trong đầu ra công cụ calc_body_metrics của agent
    references: list[HealthMetricReferenceOut] = []
    # Thang BMI để giao diện vẽ (asia, global); luôn trả, không có trong đầu ra công cụ của agent
    bmi_scales: list[BmiScaleOut] = []
