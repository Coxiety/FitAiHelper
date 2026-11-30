"""API tìm thực phẩm cho giao diện nhật ký bữa ăn (dùng chung logic với lookup_food) và duyệt danh mục.

GET /foods/browse phỏng theo Coxiety/FitAiHelper@4e8dafb (Hai Dong Nguyen); bản này không nhận từ khoá q
(tìm theo tên luôn đi qua search_foods để giữ xử lý từ nhiều nghĩa và nguyên liệu sống).
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies.auth import get_current_user
from api.schemas.meals import (
    Ambiguity,
    AmbiguityMeaning,
    AmbiguityOption,
    FoodBrowseOut,
    FoodGroupOut,
    FoodSearchItem,
    FoodSearchOut,
    FoodSourceInfo,
    Nutrients,
    RawOnly,
)
from core.database import get_db
from models.food import Food
from models.user import User
from services.foods.lookup import (
    MAX_QUERY_LENGTH,
    AmbiguousFoodQuery,
    FoodLookupError,
    FoodQueryError,
    RawOnlyFoodQuery,
    search_foods,
)
from services.foods.preparation import FoodPreparation
from services.foods.sources import ADMIN_MANUAL, SHORT_LABELS, source_code

router = APIRouter(prefix="/foods", tags=["Foods"])

SEARCH_LIMIT = 10
BROWSE_PAGE_SIZE = 20
BROWSE_MAX_PAGE_SIZE = 50
BROWSE_MAX_PAGE = 10_000


@router.get("", response_model=FoodSearchOut)
async def search_food_items(
    q: str = Query(..., max_length=MAX_QUERY_LENGTH, description="Tên thực phẩm, có dấu hoặc không dấu"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Tối đa 10 mục kèm giá trị trên 100 g phần ăn được. Mục `is_suggestion` chỉ là gợi ý
    gần nhất khi không có mục nào chứa đủ các từ — không phải kết quả đúng tên. Từ có nhiều nghĩa
    ("bơ") trả status="ambiguous" kèm các lựa chọn (không số liệu) để người dùng chọn."""
    try:
        matches = await search_foods(db, q, limit=SEARCH_LIMIT)
    except AmbiguousFoodQuery as amb:
        return FoodSearchOut(query=q, status="ambiguous", items=[], ambiguity=Ambiguity(
            term=amb.term,
            meanings=[AmbiguityMeaning(
                label=m.label, search=m.search,
                options=[AmbiguityOption(id=f.id, name_vi=f.name_vi, group_name=f.group_name,
                                         preparation=f.preparation or FoodPreparation.UNKNOWN,
                                         source_label=SHORT_LABELS.get(source_code(f), source_code(f)))
                         for f in m.foods],
            ) for m in amb.meanings],
        ))
    except FoodQueryError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except FoodLookupError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                            detail="Bảng thực phẩm tạm thời không truy cập được.")
    except RawOnlyFoodQuery as raw:
        return FoodSearchOut(
            query=q, status="raw_only",
            items=[food_search_item(f, match="partial") for f in raw.foods],
            raw_only=RawOnly(
                dish=raw.dish.label, raw_label=raw.dish.raw_label,
                note=(f"Bảng chỉ có {raw.dish.raw_label} SỐNG, không có {raw.dish.label} đã nấu. Đừng nhập khối "
                      f"lượng {raw.dish.label} chín vào số liệu {raw.dish.raw_label} sống."),
            ),
        )
    items = [
        food_search_item(m.food, match="suggestion" if m.is_suggestion else "exact" if m.is_exact else "partial",
              is_suggestion=m.is_suggestion, matched_via=m.matched_via, note=m.note)
        for m in matches[:SEARCH_LIMIT]
    ]
    return FoodSearchOut(query=q, items=items)


@router.get("/browse", response_model=FoodBrowseOut)
async def browse_food_items(
    group: Optional[str] = Query(None, max_length=255, description="Tên nhóm (lấy từ danh sách groups)"),
    page: int = Query(1, ge=1, le=BROWSE_MAX_PAGE),
    page_size: int = Query(BROWSE_PAGE_SIZE, ge=1, le=BROWSE_MAX_PAGE_SIZE),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Duyệt danh mục theo nhóm, chia trang (tối đa 50 mục/trang), kèm nguồn và số liệu trên 100 g.
    Nhóm không tồn tại → danh sách rỗng (không lỗi)."""
    group = (group or "").strip() or None
    where = [Food.group_name == group] if group else []
    try:
        total = (await db.execute(select(func.count()).select_from(Food).where(*where))).scalar_one()
        rows = (await db.execute(
            select(Food).where(*where)
            .order_by(Food.source_id, Food.group_code.asc().nulls_last(), Food.name_search, Food.id)
            .offset((page - 1) * page_size).limit(page_size)
        )).scalars().all()
        group_rows = (await db.execute(
            select(Food.group_name, func.count())
            .where(Food.group_name != "")
            .group_by(Food.group_name)
            .order_by(func.min(Food.group_code).asc().nulls_last(), Food.group_name)
        )).all()
    except SQLAlchemyError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                            detail="Bảng thực phẩm tạm thời không truy cập được.")
    return FoodBrowseOut(
        group=group, page=page, page_size=page_size, total=total,
        has_more=page * page_size < total,
        items=[food_search_item(f, match="browse") for f in rows],
        groups=[FoodGroupOut(name=name, count=count) for name, count in group_rows],
    )


def food_search_item(f, match: str, is_suggestion: bool = False, matched_via: str | None = None,
          note: str | None = None) -> FoodSearchItem:
    code = source_code(f)
    return FoodSearchItem(
        id=f.id, code=f.code, name_vi=f.name_vi, name_en=f.name_en, name_original=f.name_original,
        group_name=f.group_name, refuse_pct=f.refuse_pct, source_page=f.source_page,
        source=FoodSourceInfo(code=code, label=SHORT_LABELS.get(code, code), title=f.source.title, ref=f.source_ref,
                              note=f.source_note if code == ADMIN_MANUAL else None),
        per_100g=Nutrients(energy_kcal=f.energy_kcal, protein_g=f.protein_g, fat_g=f.fat_g,
                           carb_g=f.carb_g, fiber_g=f.fiber_g),
        carb_total_g=f.carb_total_g, match=match, is_suggestion=is_suggestion,
        preparation=f.preparation or FoodPreparation.UNKNOWN, matched_via=matched_via, note=note,
    )
