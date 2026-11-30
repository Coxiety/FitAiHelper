"""API nhật ký bữa ăn (FR9) và tổng hợp theo ngày.

user_id luôn lấy từ JWT. Bản ghi của user khác trả 404 giống bản ghi không tồn tại.
Giá trị dinh dưỡng do server tính từ bảng foods theo grams (client không gửi).
"""
import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies.auth import get_current_user
from api.schemas.meals import (
    AnalyzeMealPhotoOut,
    DailySummaryOut,
    DayMealsOut,
    DetectedFoodItemOut,
    LabelMealCreate,
    MealCreate,
    MealOut,
    MealUpdate,
    NutritionLabelOut,
    ScaleReadingOut,
)
from core.database import get_db
from models.food import Food
from models.meal_log import MealLog, MealType
from models.user import User
from services import meals as meal_service
from services.meal_vision import analyze_meal_photo

MAX_PHOTO_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"}

router = APIRouter(prefix="/meals", tags=["Meals"])

NOT_FOUND = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy mục nhật ký.")


def meal_out(meal: MealLog, food: Optional[Food]) -> MealOut:
    return MealOut(
        id=meal.id,
        food_id=meal.food_id,
        food_name=food.name_vi if food is not None else (meal.custom_food_name or "Sản phẩm từ nhãn dinh dưỡng"),
        refuse_pct=food.refuse_pct if food is not None else None,
        eaten_on=meal.eaten_on,
        meal_type=meal.meal_type,
        grams=meal.grams,
        created_at=meal.created_at,
        energy_kcal=meal.energy_kcal,
        protein_g=meal.protein_g,
        fat_g=meal.fat_g,
        carb_g=meal.carb_g,
        fiber_g=meal.fiber_g,
    )


def _day(value: Optional[date]) -> date:
    return value or meal_service.today_vn()


@router.post("", response_model=MealOut, status_code=status.HTTP_201_CREATED)
async def create_meal(
    body: MealCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        meal = await meal_service.create_meal(
            db, current_user.id, body.food_id, body.grams, body.meal_type, body.eaten_on
        )
        meal, food = await meal_service.get_meal_with_food(db, current_user.id, meal.id)
    except meal_service.MealFoodNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except meal_service.MealDateError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    await db.commit()
    return meal_out(meal, food)


@router.post("/from-label", response_model=MealOut, status_code=status.HTTP_201_CREATED)
async def create_label_meal(
    body: LabelMealCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lưu bữa ăn đọc trực tiếp từ ảnh chụp bảng Nutrition Facts trên bao bì."""
    try:
        meal = await meal_service.create_label_meal(
            db,
            current_user.id,
            body.food_name,
            body.grams,
            body.meal_type,
            {
                "energy_kcal": body.energy_kcal,
                "protein_g": body.protein_g,
                "fat_g": body.fat_g,
                "carb_g": body.carb_g,
                "fiber_g": body.fiber_g,
            },
            body.eaten_on,
        )
    except meal_service.MealDateError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    await db.commit()
    return meal_out(meal, None)


@router.get("", response_model=DayMealsOut)
async def list_meals(
    day: Optional[date] = Query(None, alias="date", description="YYYY-MM-DD; mặc định hôm nay (giờ Việt Nam)"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    day = _day(day)
    groups: dict[MealType, list[MealOut]] = {t: [] for t in MealType}
    for meal, food in await meal_service.list_meals(db, current_user.id, day):
        groups[meal.meal_type].append(meal_out(meal, food))
    return DayMealsOut(date=day, meals=groups)


# Khai báo TRƯỚC "/{meal_id}" để "summary" không bị hiểu là id
@router.get("/summary", response_model=DailySummaryOut)
async def get_daily_summary(
    day: Optional[date] = Query(None, alias="date", description="YYYY-MM-DD; mặc định hôm nay (giờ Việt Nam)"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await meal_service.daily_summary(db, current_user.id, _day(day))


@router.post("/analyze-photo", response_model=AnalyzeMealPhotoOut)
async def analyze_meal_photo_endpoint(
    file: UploadFile = File(...),
    caption: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Nhận diện món ăn từ ảnh chụp/tải lên rồi đối chiếu dinh dưỡng từ bảng foods."""
    content_type = (file.content_type or "image/jpeg").split(";")[0].strip().lower()
    if content_type not in ALLOWED_IMAGE_TYPES and not content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Vui lòng chọn tệp ảnh hợp lệ (JPG, PNG, WEBP hoặc HEIC).",
        )

    raw_bytes = await file.read(MAX_PHOTO_BYTES + 1)
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tệp ảnh rỗng, vui lòng chụp hoặc chọn ảnh khác.",
        )
    if len(raw_bytes) > MAX_PHOTO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Ảnh quá lớn (tối đa 10 MB). Vui lòng chọn ảnh nhẹ hơn.",
        )

    mime_type = "image/jpeg" if content_type == "image/jpg" else content_type
    try:
        result = await analyze_meal_photo(
            db=db,
            image_bytes=raw_bytes,
            mime_type=mime_type,
            caption=caption,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Không thể phân tích ảnh lúc này. Vui lòng thử lại sau.",
        )

    return AnalyzeMealPhotoOut(
        photo_type=result.photo_type,
        meal_type=result.meal_type,
        items=[
            DetectedFoodItemOut(
                display_name=i.display_name,
                query_vi=i.query_vi,
                grams=i.grams,
                matched=i.matched,
                food_id=i.food_id,
                food_name_vi=i.food_name_vi,
                energy_kcal=i.energy_kcal,
                protein_g=i.protein_g,
                fat_g=i.fat_g,
                carb_g=i.carb_g,
                note=i.note,
            )
            for i in result.items
        ],
        nutrition_label=(
            NutritionLabelOut(
                product_name=result.nutrition_label.product_name,
                serving_size_text=result.nutrition_label.serving_size_text,
                serving_grams=result.nutrition_label.serving_grams,
                energy_kcal=result.nutrition_label.energy_kcal,
                protein_g=result.nutrition_label.protein_g,
                fat_g=result.nutrition_label.fat_g,
                carb_g=result.nutrition_label.carb_g,
                fiber_g=result.nutrition_label.fiber_g,
            )
            if result.nutrition_label is not None
            else None
        ),
        scale_reading=(
            ScaleReadingOut(
                weight_kg=result.scale_reading.weight_kg,
                raw_value=result.scale_reading.raw_value,
                unit=result.scale_reading.unit,
            )
            if result.scale_reading is not None
            else None
        ),
        notes=result.notes,
        disclaimer=result.disclaimer,
        total_kcal=result.total_kcal,
        total_protein_g=result.total_protein_g,
        total_fat_g=result.total_fat_g,
        total_carb_g=result.total_carb_g,
    )


@router.patch("/{meal_id}", response_model=MealOut)
async def update_meal(
    meal_id: uuid.UUID,
    body: MealUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Chỉ sửa grams và meal_type; đổi grams thì server tính lại giá trị dinh dưỡng."""
    try:
        await meal_service.update_meal(db, current_user.id, meal_id, body.grams, body.meal_type)
        meal, food = await meal_service.get_meal_with_food(db, current_user.id, meal_id)
    except meal_service.MealNotFoundError:
        raise NOT_FOUND
    await db.commit()
    return meal_out(meal, food)


@router.delete("/{meal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_meal(
    meal_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        await meal_service.delete_meal(db, current_user.id, meal_id)
    except meal_service.MealNotFoundError:
        raise NOT_FOUND
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
