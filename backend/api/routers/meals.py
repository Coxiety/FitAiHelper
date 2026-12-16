"""API nhật ký bữa ăn (FR9) và tổng hợp theo ngày.

user_id luôn lấy từ JWT. Bản ghi của user khác trả 404 giống bản ghi không tồn tại.
Giá trị dinh dưỡng do server tính từ bảng foods theo grams (client không gửi).
"""
import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies.auth import get_current_user
from api.schemas.meals import (
    AnalyzeMealPhotoOut,
    DailySummaryOut,
    DayMealsOut,
    DetectedFoodItemOut,
    LabelAnalysisOut,
    LabelMealCreate,
    LabelNutrientsOut,
    MealCreate,
    MealOut,
    MealUpdate,
    NutritionLabelOut,
    PhotoAnalysisOut,
    PhotoConsentIn,
    PhotoDishOption,
    PhotoItemOut,
    PhotoScanStatusOut,
    ScaleReadingOut,
)
from api.routers.foods import food_search_item
from core.config import settings
from core.database import get_db
from models.food import Food
from models.meal_log import MealLog, MealType
from models.user import User
from services import meals as meal_service
from services import label_vision, meal_vision, photo_quota
from services.foods.lookup import FoodLookupError
from services.meal_photo import ALLOWED_MIME, CleanPhoto, PhotoError, PhotoTooLarge, read_limited, sanitize_photo
from services.meal_vision import analyze_meal_photo

MAX_PHOTO_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"}

router = APIRouter(prefix="/meals", tags=["Meals"])

NOT_FOUND = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy mục nhật ký.")

PHOTO_PROVIDER = "Google (mô hình Gemini)"
PHOTO_NOTICE = (
    "Khi quét, ảnh bữa ăn hoặc nhãn dinh dưỡng bạn chọn được gửi tới Google (mô hình Gemini) để nhận diện món ăn "
    "hoặc đọc số trên nhãn. Trước khi gửi, FitAI thu nhỏ "
    "ảnh và xoá thông tin đi kèm (EXIF, gồm vị trí GPS). FitAI không lưu ảnh xuống đĩa hay cơ sở dữ liệu và không "
    "ghi ảnh hay nội dung ảnh vào nhật ký hệ thống. Google xử lý ảnh theo điều khoản Gemini API và có thể dùng "
    "nội dung gửi lên để cải thiện sản phẩm (tùy gói dịch vụ bạn đang dùng). Đừng chụp mặt người, giấy tờ hay "
    "thông tin riêng. Kết quả chỉ là ước lượng: bạn xem và sửa trước khi lưu. Bạn có thể rút lại đồng ý bất cứ lúc nào."
)
OPENROUTER_PHOTO_NOTICE_TEMPLATE = (
    "Khi quét, ảnh bữa ăn hoặc nhãn dinh dưỡng bạn chọn được gửi tới OpenRouter (mô hình {model}) để nhận diện "
    "món ăn hoặc đọc số trên nhãn. Trước khi gửi, FitAI thu nhỏ ảnh và xoá thông tin đi kèm (EXIF, gồm vị trí GPS). "
    "FitAI không lưu ảnh xuống đĩa hay cơ sở dữ liệu và không ghi ảnh hay nội dung ảnh vào nhật ký hệ thống. "
    "Nhà cung cấp xử lý ảnh theo điều khoản dịch vụ tương ứng. Đừng chụp mặt người, giấy tờ hay thông tin riêng. "
    "Kết quả chỉ là ước lượng: bạn xem và sửa trước khi lưu. Bạn có thể rút lại đồng ý bất cứ lúc nào."
)

def meal_out(meal: MealLog, food: Optional[Food]) -> MealOut:
    """food = None với món từ nhãn dinh dưỡng: tên, đơn vị, khẩu phần lấy từ chính dòng nhật ký."""
    common = dict(
        id=meal.id, food_id=meal.food_id, eaten_on=meal.eaten_on, meal_type=meal.meal_type, grams=meal.grams,
        created_at=meal.created_at, energy_kcal=meal.energy_kcal, protein_g=meal.protein_g, fat_g=meal.fat_g,
        carb_g=meal.carb_g, fiber_g=meal.fiber_g,
    )
    if meal.is_label:
        return MealOut(
            **common,
            food_name=meal.label_name or meal.custom_food_name or "Sản phẩm từ nhãn dinh dưỡng",
            refuse_pct=None,
            source=meal_service.SOURCE_LABEL,
            unit=meal.label_unit or "g",
            serving_text=meal.label_serving_text,
            carb_note=meal_service.LABEL_CARB_NOTE,
        )
    return MealOut(**common, food_name=food.name_vi, refuse_pct=food.refuse_pct)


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
    """Lưu món đọc từ nhãn dinh dưỡng bao bì, SAU KHI người dùng đã xem và sửa (không có đường tự lưu). Server quy
    đổi số liệu nhãn ra trên 100 g/ml, lưu vào dòng nhật ký (food_id NULL) và tự tính kcal/macro của phần ăn. Không
    thêm gì vào bảng foods."""
    try:
        per_100 = meal_service.label_per_100(body.nutrients.model_dump(), body.basis, body.serving_amount)
        meal = await meal_service.create_label_meal(
            db, current_user.id, name=body.name, unit=body.unit, serving_text=body.serving_text, per_100=per_100,
            grams=body.grams, meal_type=body.meal_type, eaten_on=body.eaten_on)
    except (meal_service.LabelValueError, meal_service.MealDateError) as exc:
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


@router.post("/analyze-smart", response_model=AnalyzeMealPhotoOut)
async def analyze_meal_photo_endpoint(
    file: UploadFile = File(...),
    caption: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Nhận diện đa chế độ (món ăn / bảng Nutrition Facts / mặt cân) và đối chiếu dinh dưỡng từ bảng foods."""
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


NO_CONSENT_TEXT = ("Bạn cần đọc thông báo và đồng ý gửi ảnh tới Google (mô hình Gemini) trước khi quét. "
                   "Bạn vẫn có thể tìm hoặc duyệt danh mục để ghi món.")


def _photo_consent_copy() -> tuple[str, str, str]:
    """Trả (provider, notice, no_consent_text) khớp với `settings.LLM_PROVIDER` hiện tại."""
    if settings.LLM_PROVIDER.strip().lower() == "openrouter":
        model_name = (settings.OPENROUTER_MODEL or "AI").strip()
        provider = f"OpenRouter ({model_name})"
        notice = OPENROUTER_PHOTO_NOTICE_TEMPLATE.format(model=model_name)
        no_consent = (
            f"Bạn cần đọc thông báo và đồng ý gửi ảnh tới {provider} trước khi quét. "
            "Bạn vẫn có thể tìm hoặc duyệt danh mục để ghi món."
        )
        return provider, notice, no_consent
    return PHOTO_PROVIDER, PHOTO_NOTICE, NO_CONSENT_TEXT


# ── Quét ảnh: đồng ý gửi ảnh và lượt còn lại (khai báo TRƯỚC "/{meal_id}") ───
async def _photo_status(db: AsyncSession, user: User) -> PhotoScanStatusOut:
    consented_at = await photo_quota.get_photo_consent(db, user.id)
    limit = settings.MEAL_PHOTO_DAILY_LIMIT
    used = await photo_quota.used_today(db, user.id)
    provider, notice, _ = _photo_consent_copy()
    return PhotoScanStatusOut(
        consented=consented_at is not None, consented_at=consented_at, provider=provider,
        notice=notice, daily_limit=limit, used_today=used, remaining_today=max(0, limit - used),
        max_bytes=settings.MEAL_PHOTO_MAX_BYTES, accepted_types=list(ALLOWED_MIME),
    )


@router.get("/photo-consent", response_model=PhotoScanStatusOut)
async def get_photo_consent(current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Đã đồng ý gửi ảnh chưa, lượt quét còn lại hôm nay, giới hạn và câu thông báo."""
    return await _photo_status(db, current_user)


@router.put("/photo-consent", response_model=PhotoScanStatusOut)
async def give_photo_consent(
    body: PhotoConsentIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Ghi nhận đồng ý gửi ảnh tới nhà cung cấp mô hình (body phải là {"consent": true})."""
    await photo_quota.give_photo_consent(db, current_user.id)
    await db.commit()
    return await _photo_status(db, current_user)


@router.delete("/photo-consent", response_model=PhotoScanStatusOut)
async def revoke_photo_consent(current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Rút lại đồng ý: các lần quét sau bị từ chối cho tới khi đồng ý lại."""
    await photo_quota.revoke_photo_consent(db, current_user.id)
    await db.commit()
    return await _photo_status(db, current_user)


async def _accept_photo(file: UploadFile, user: User, db: AsyncSession) -> tuple[CleanPhoto, int]:
    """Bước chung của quét ảnh món và quét nhãn: đồng ý (403) → đọc ảnh ≤ MEAL_PHOTO_MAX_BYTES (413) → làm sạch:
    chỉ JPEG/PNG/WebP, xoá EXIF/GPS, thu nhỏ (415/413) → trừ một lượt hôm nay, DÙNG CHUNG cho hai loại quét (429;
    ảnh lỗi ở bước trước KHÔNG tốn lượt). Trả (ảnh đã làm sạch, số lượt còn lại). Không lưu ảnh."""
    if await photo_quota.get_photo_consent(db, user.id) is None:
        _, _, no_consent = _photo_consent_copy()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=no_consent)
    try:
        raw = await read_limited(file, settings.MEAL_PHOTO_MAX_BYTES)
        photo = await run_in_threadpool(sanitize_photo, raw)
    except PhotoError as exc:
        code = (status.HTTP_413_REQUEST_ENTITY_TOO_LARGE if isinstance(exc, PhotoTooLarge)
                else status.HTTP_415_UNSUPPORTED_MEDIA_TYPE)
        raise HTTPException(status_code=code, detail=str(exc))
    finally:
        await file.close()
    del raw

    try:
        remaining = await photo_quota.reserve_scan(db, user.id, settings.MEAL_PHOTO_DAILY_LIMIT)
    except photo_quota.PhotoQuotaExceeded as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc))
    await db.commit()   # lượt tính ngay cả khi gọi mô hình lỗi (không cho gọi lặp vô hạn)
    return photo, remaining


def _photo_item(item: meal_vision.AnalyzedItem) -> PhotoItemOut:
    d = item.detected
    return PhotoItemOut(
        name=d.name or d.query, cooking=d.cooking, display_name=d.display_name, query=d.query,
        estimated_grams=d.estimated_grams, grams_source=d.grams_source, status=item.status,
        pick_reason=item.pick_reason, approximate=item.approximate, approx_label=item.approx_label,
        side=item.side is not None,
        food=food_search_item(item.food, match="exact") if item.food is not None else None,
        options=[food_search_item(o.food, match=o.kind, is_suggestion=o.kind == meal_vision.OPTION_SUGGESTION)
                 for o in item.options],
        note=item.note,
    )


@router.post("/analyze-photo", response_model=PhotoAnalysisOut)
async def analyze_photo(
    file: UploadFile = File(..., description="Ảnh JPEG / PNG / WebP của bữa ăn"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    model: meal_vision.VisionModel = Depends(meal_vision.get_vision_model),
):
    """Nhận diện món trong ảnh rồi ghép với bảng thực phẩm. KHÔNG ghi nhật ký và KHÔNG lưu ảnh.

    Thứ tự: đồng ý (403) → đọc ảnh ≤ MEAL_PHOTO_MAX_BYTES (413) → làm sạch: chỉ JPEG/PNG/WebP, xoá EXIF/GPS, thu
    nhỏ (415/413) → trừ một lượt hôm nay (429; ảnh lỗi ở bước trước KHÔNG tốn lượt) → gửi ảnh ĐÃ làm sạch cho mô
    hình (503 câu chung; trả lời sai dạng → 422) → mỗi thành phần tự chọn mục (meal_vision.pick_for_photo) → không có món nào (422)."""
    photo, remaining = await _accept_photo(file, current_user, db)
    try:
        parsed = await meal_vision.call_model(model, photo)
    except (meal_vision.VisionUnavailable, meal_vision.VisionUnreadable) as exc:
        code = (status.HTTP_503_SERVICE_UNAVAILABLE if isinstance(exc, meal_vision.VisionUnavailable)
                else status.HTTP_422_UNPROCESSABLE_ENTITY)
        raise HTTPException(status_code=code, detail=str(exc))
    if not parsed.items:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=meal_vision.NOT_RECOGNIZED_TEXT)
    try:
        items, extras = await meal_vision.match_photo(db, parsed)
        dishes = await meal_vision.dish_options(db, parsed.dish_name)
    except FoodLookupError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                            detail="Bảng thực phẩm tạm thời không truy cập được.")
    return PhotoAnalysisOut(
        dish_name=parsed.dish_name, items=[_photo_item(i) for i in items],
        dish_options=[PhotoDishOption(food=food_search_item(d.food, match="partial"), serving_label=d.serving_label,
                                      serving_grams=d.serving_grams) for d in dishes],
        extras=extras, extras_note=meal_vision.EXTRAS_NOTE, portion_note=meal_vision.PORTION_NOTE,
        disclaimer=meal_vision.PHOTO_ACCURACY_DISCLAIMER, remaining_today=remaining)


@router.post("/analyze-label", response_model=LabelAnalysisOut)
async def analyze_label(
    file: UploadFile = File(..., description="Ảnh JPEG / PNG / WebP của bảng thông tin dinh dưỡng trên bao bì"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    model: meal_vision.VisionModel = Depends(meal_vision.get_vision_model),
):
    """Đọc nhãn dinh dưỡng bao bì. KHÔNG ghi nhật ký và KHÔNG lưu ảnh: người dùng xem, sửa rồi tự lưu qua
    POST /meals/from-label.

    Thứ tự lỗi giống /analyze-photo (đồng ý 403 → 413 → 415 → lượt 429, dùng chung 10 lượt/ngày) → mô hình (503 câu
    chung) → không đọc được nhãn / trả lời sai dạng (422) hoặc không phải nhãn (422, câu khác); hai trường hợp 422 VẪN
    tính lượt. Quy đổi kJ, cột trên 100, kẹp giới hạn và cảnh báo do server làm (services/label_vision.py)."""
    photo, remaining = await _accept_photo(file, current_user, db)
    try:
        reading = await label_vision.call_model(model, photo)
    except meal_vision.VisionUnavailable as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    except (label_vision.LabelUnreadable, label_vision.NotALabel) as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    return LabelAnalysisOut(
        product_name=reading.product_name, unit=reading.unit, serving_text=reading.serving_text,
        serving_amount=reading.serving_amount, basis=reading.basis,
        nutrients=LabelNutrientsOut(**reading.nutrients), energy_from_kj=reading.energy_from_kj,
        needs_serving_amount=reading.needs_serving_amount, uncertain_fields=reading.uncertain_fields,
        warnings=reading.warnings, notes=reading.notes, disclaimer=label_vision.DISCLAIMER,
        remaining_today=remaining)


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
