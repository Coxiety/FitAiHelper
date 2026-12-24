"""Thống kê tổng quan cho tab "Tổng quan" của trang Quản trị. require_admin; Cache-Control: no-store đặt bằng
middleware cho /admin/*. Chỉ số tổng hợp, không danh tính (xem services/admin_stats.py)."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies.admin import require_admin
from api.schemas.admin_stats import OverviewOut
from core.database import get_db
from models.user import User
from services import admin_stats

router = APIRouter(prefix="/admin/stats", tags=["Admin"])


@router.get("/overview", response_model=OverviewOut)
async def get_overview(days: int = Query(7, description="7, 30 hoặc 90"), admin: User = Depends(require_admin),
                       db: AsyncSession = Depends(get_db)):
    if days not in admin_stats.STATS_DAYS:
        raise HTTPException(status_code=422, detail="days phải là 7, 30 hoặc 90.")
    return OverviewOut(**await admin_stats.overview(db, days))
