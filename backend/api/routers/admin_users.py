"""Danh sách người dùng cho tab "Người dùng" của trang Quản trị — CHỈ XEM (không khoá, không đổi mật khẩu).
require_admin; Cache-Control: no-store đặt bằng middleware cho /admin/*."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies.admin import require_admin
from api.schemas.admin_users import SortKey, UsersOverviewOut
from core.database import get_db
from models.user import User
from services import admin_users

router = APIRouter(prefix="/admin/users", tags=["Admin"])


@router.get("/overview", response_model=UsersOverviewOut)
async def get_users_overview(
    sort: SortKey = Query("last_active"),
    page: int = Query(1, ge=1),
    page_size: int = Query(admin_users.DEFAULT_PAGE_SIZE, ge=1, le=admin_users.MAX_PAGE_SIZE),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return UsersOverviewOut(**await admin_users.overview(db, sort, page, page_size))
