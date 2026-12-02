"""Nhật ký buổi tập tự do của người dùng (WorkoutLog).

- Chỉ ghi nhận hoạt động, thể loại, thời lượng (1–600 phút), cường độ và ghi chú; KHÔNG ước tính kcal đốt.
- user_id luôn lấy từ JWT; bản ghi của user khác coi như không tồn tại (WorkoutNotFoundError → 404).
- Ngày theo giờ Việt Nam (today_vn / check_eaten_on dùng chung từ services.meals).
"""
from __future__ import annotations

import calendar
import uuid
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.training import TrainingProgram
from models.training_progress import (
    MAX_MINUTES_DONE,
    MUSCLE_GROUP_CODES,
    ProgramDayCompletion,
    ProgramEnrollment,
    WorkoutCategory,
    WorkoutIntensity,
    WorkoutLog,
)
from services import meals as meal_service
from services.progress import monday_of


class WorkoutNotFoundError(LookupError):
    """Không tìm thấy buổi tập với id này của user hiện tại."""


class WorkoutValidationError(ValueError):
    """Dữ liệu buổi tập không hợp lệ."""


_CATEGORY_ALIASES: dict[str, WorkoutCategory] = {
    "cardio": WorkoutCategory.CARDIO,
    "tim mach": WorkoutCategory.CARDIO,
    "chay": WorkoutCategory.CARDIO,
    "dap xe": WorkoutCategory.CARDIO,
    "boi": WorkoutCategory.CARDIO,
    "strength": WorkoutCategory.STRENGTH,
    "suc manh": WorkoutCategory.STRENGTH,
    "gym": WorkoutCategory.STRENGTH,
    "ta": WorkoutCategory.STRENGTH,
    "mobility": WorkoutCategory.MOBILITY,
    "gian co": WorkoutCategory.MOBILITY,
    "yoga": WorkoutCategory.MOBILITY,
    "pilates": WorkoutCategory.MOBILITY,
    "sport": WorkoutCategory.SPORT,
    "the thao": WorkoutCategory.SPORT,
    "bong da": WorkoutCategory.SPORT,
    "cau long": WorkoutCategory.SPORT,
    "other": WorkoutCategory.OTHER,
    "khac": WorkoutCategory.OTHER,
}

_INTENSITY_ALIASES: dict[str, WorkoutIntensity] = {
    "light": WorkoutIntensity.LIGHT,
    "nhe": WorkoutIntensity.LIGHT,
    "nhẹ": WorkoutIntensity.LIGHT,
    "easy": WorkoutIntensity.LIGHT,
    "moderate": WorkoutIntensity.MODERATE,
    "vua": WorkoutIntensity.MODERATE,
    "vừa": WorkoutIntensity.MODERATE,
    "medium": WorkoutIntensity.MODERATE,
    "vigorous": WorkoutIntensity.VIGOROUS,
    "nang": WorkoutIntensity.VIGOROUS,
    "nặng": WorkoutIntensity.VIGOROUS,
    "manh": WorkoutIntensity.VIGOROUS,
    "mạnh": WorkoutIntensity.VIGOROUS,
    "hard": WorkoutIntensity.VIGOROUS,
    "high": WorkoutIntensity.VIGOROUS,
}


def normalize_workout_category(raw: str | WorkoutCategory | None) -> WorkoutCategory:
    if isinstance(raw, WorkoutCategory):
        return raw
    val = (raw or "").strip().lower()
    if val in _CATEGORY_ALIASES:
        return _CATEGORY_ALIASES[val]
    try:
        return WorkoutCategory(val)
    except ValueError:
        return WorkoutCategory.OTHER


def normalize_workout_intensity(raw: str | WorkoutIntensity | None) -> WorkoutIntensity:
    if isinstance(raw, WorkoutIntensity):
        return raw
    val = (raw or "").strip().lower()
    if val in _INTENSITY_ALIASES:
        return _INTENSITY_ALIASES[val]
    try:
        return WorkoutIntensity(val)
    except ValueError:
        return WorkoutIntensity.MODERATE


def _validate_duration(duration_min: int) -> int:
    if not 1 <= int(duration_min) <= MAX_MINUTES_DONE:
        raise WorkoutValidationError(f"Thời lượng tập phải từ 1 đến {MAX_MINUTES_DONE} phút.")
    return int(duration_min)


def _check_trained_on(day: date | None) -> date:
    target = day or meal_service.today_vn()
    try:
        return meal_service.check_eaten_on(target)
    except meal_service.MealDateError as exc:
        raise WorkoutValidationError(str(exc)) from exc


async def _get_own_workout(db: AsyncSession, user_id: uuid.UUID, workout_id: uuid.UUID) -> WorkoutLog:
    res = await db.execute(select(WorkoutLog).where(WorkoutLog.id == workout_id, WorkoutLog.user_id == user_id))
    workout = res.scalar_one_or_none()
    if workout is None:
        raise WorkoutNotFoundError("Không tìm thấy buổi tập.")
    return workout


_MUSCLE_TEXT_RULES: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (("push-up", "pushup", "chống đẩy", "hít đất", "bench press", "đẩy ngực", "ngực", "floor press"), ("chest", "triceps", "shoulders")),
    (("dip", "xà kép"), ("chest", "triceps", "shoulders")),
    (("pull-up", "pullup", "chin-up", "kéo xà", "lat pulldown", "kéo cáp", "row", "lưng", "xô"), ("upper_back", "biceps", "forearms")),
    (("deadlift", "nâng tạ đòn"), ("lower_back", "glutes", "hamstrings", "forearms", "upper_back")),
    (("squat", "leg press", "lunge", "chùng chân", "đùi trước", "chân", "mông"), ("quads", "glutes", "hamstrings")),
    (("leg curl", "đùi sau", "glute bridge", "nâng hông"), ("hamstrings", "glutes")),
    (("curl", "cuốn tạ", "bắp tay trước", "tay trước"), ("biceps", "forearms")),
    (("triceps", "duỗi tạ", "tay sau"), ("triceps", "shoulders")),
    (("shoulder", "vai", "overhead"), ("shoulders", "triceps")),
    (("plank", "dead bug", "bird-dog", "bụng", "core", "gập bụng"), ("abs", "lower_back")),
    (("chạy", "run", "đạp xe", "cycling", "đi bộ", "walk", "nhón bắp chân", "calf", "cardio"), ("quads", "hamstrings", "calves", "glutes")),
)


def infer_muscle_groups(
    activity_name: str,
    category: WorkoutCategory,
    notes: str | None = None,
    explicit: list[str] | tuple[str, ...] | None = None,
) -> list[str]:
    """Chuẩn hoá danh sách nhóm cơ được tập; tự suy từ tên bài/ghi chú nếu không truyền sẵn."""
    clean = [m for m in dict.fromkeys(explicit or []) if m in MUSCLE_GROUP_CODES]
    if clean:
        return clean
    text = f"{activity_name} {notes or ''}".lower()
    inferred: list[str] = []
    for kws, muscles in _MUSCLE_TEXT_RULES:
        if any(kw in text for kw in kws):
            for m in muscles:
                if m not in inferred:
                    inferred.append(m)
    if inferred:
        return inferred
    if category == WorkoutCategory.CARDIO:
        return ["quads", "hamstrings", "calves"]
    if category == WorkoutCategory.STRENGTH:
        return ["chest", "upper_back", "quads", "abs"]
    if category == WorkoutCategory.MOBILITY:
        return ["lower_back", "shoulders", "hamstrings"]
    return []


async def create_workout(
    db: AsyncSession,
    user_id: uuid.UUID,
    activity_name: str,
    duration_min: int,
    category: WorkoutCategory = WorkoutCategory.OTHER,
    intensity: WorkoutIntensity = WorkoutIntensity.MODERATE,
    trained_on: date | None = None,
    notes: str | None = None,
    muscle_groups: list[str] | tuple[str, ...] | None = None,
) -> WorkoutLog:
    name = (activity_name or "").strip()
    if not name:
        raise WorkoutValidationError("Tên hoạt động không được để trống.")
    clean_notes = notes.strip()[:300] if notes and notes.strip() else None
    workout = WorkoutLog(
        user_id=user_id,
        trained_on=_check_trained_on(trained_on),
        activity_name=name[:120],
        category=category,
        duration_min=_validate_duration(duration_min),
        intensity=intensity,
        notes=clean_notes,
        muscle_groups=infer_muscle_groups(name, category, clean_notes, explicit=muscle_groups),
    )
    db.add(workout)
    await db.flush()
    await db.refresh(workout)
    return workout


async def list_workouts(
    db: AsyncSession,
    user_id: uuid.UUID,
    day: date | None = None,
    week_start: date | None = None,
) -> tuple[date, date, list[WorkoutLog]]:
    """Liệt kê buổi tập của user theo ngày cụ thể hoặc theo tuần (mặc định tuần hiện tại giờ VN)."""
    if day is not None:
        start_day, end_day = day, day
    else:
        start_day = week_start or monday_of(meal_service.today_vn())
        if start_day.weekday() != 0:
            raise WorkoutValidationError("week_start phải là thứ Hai.")
        end_day = start_day + timedelta(days=6)

    stmt = (
        select(WorkoutLog)
        .where(
            WorkoutLog.user_id == user_id,
            WorkoutLog.trained_on >= start_day,
            WorkoutLog.trained_on <= end_day,
        )
        .order_by(WorkoutLog.trained_on.desc(), WorkoutLog.created_at.desc(), WorkoutLog.id)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    return start_day, end_day, rows


async def update_workout(
    db: AsyncSession,
    user_id: uuid.UUID,
    workout_id: uuid.UUID,
    activity_name: str | None = None,
    duration_min: int | None = None,
    category: WorkoutCategory | None = None,
    intensity: WorkoutIntensity | None = None,
    notes: str | None = None,
    clear_notes: bool = False,
    muscle_groups: list[str] | tuple[str, ...] | None = None,
) -> WorkoutLog:
    workout = await _get_own_workout(db, user_id, workout_id)
    if activity_name is not None:
        cleaned = activity_name.strip()
        if not cleaned:
            raise WorkoutValidationError("Tên hoạt động không được để trống.")
        workout.activity_name = cleaned[:120]
    if duration_min is not None:
        workout.duration_min = _validate_duration(duration_min)
    if category is not None:
        workout.category = category
    if intensity is not None:
        workout.intensity = intensity
    if clear_notes:
        workout.notes = None
    elif notes is not None:
        workout.notes = notes.strip()[:300] or None
    if muscle_groups is not None:
        workout.muscle_groups = [m for m in dict.fromkeys(muscle_groups) if m in MUSCLE_GROUP_CODES]
    await db.flush()
    await db.refresh(workout)
    return workout


async def delete_workout(db: AsyncSession, user_id: uuid.UUID, workout_id: uuid.UUID) -> None:
    workout = await _get_own_workout(db, user_id, workout_id)
    await db.delete(workout)
    await db.flush()


async def get_training_calendar(
    db: AsyncSession,
    user_id: uuid.UUID,
    month: str | None = None,
) -> dict:
    """Tổng hợp lịch ngày đã tập trong tháng (WorkoutLog + ngày hoàn thành của chương trình)."""
    today = meal_service.today_vn()
    if month is None:
        year, mon = today.year, today.month
    else:
        parts = month.strip().split("-")
        if len(parts) != 2 or not (parts[0].isdigit() and parts[1].isdigit()):
            raise WorkoutValidationError("Tham số month phải có dạng YYYY-MM.")
        year, mon = int(parts[0]), int(parts[1])
        if not (2000 <= year <= 2100 and 1 <= mon <= 12):
            raise WorkoutValidationError("Tháng hoặc năm không hợp lệ.")

    month_key = f"{year:04d}-{mon:02d}"
    last_dom = calendar.monthrange(year, mon)[1]
    start_day = date(year, mon, 1)
    end_day = date(year, mon, last_dom)

    logs = list(
        (
            await db.execute(
                select(WorkoutLog)
                .where(
                    WorkoutLog.user_id == user_id,
                    WorkoutLog.trained_on >= start_day,
                    WorkoutLog.trained_on <= end_day,
                )
                .order_by(WorkoutLog.trained_on.asc(), WorkoutLog.created_at.asc())
            )
        ).scalars().all()
    )

    program_rows = (
        await db.execute(
            select(ProgramDayCompletion, TrainingProgram.title)
            .join(ProgramEnrollment, ProgramDayCompletion.enrollment_id == ProgramEnrollment.id)
            .join(TrainingProgram, ProgramEnrollment.program_id == TrainingProgram.id)
            .where(
                ProgramEnrollment.user_id == user_id,
                ProgramDayCompletion.completed_on >= start_day,
                ProgramDayCompletion.completed_on <= end_day,
            )
            .order_by(ProgramDayCompletion.completed_on.asc(), ProgramDayCompletion.day_number.asc())
        )
    ).all()

    by_day: dict[date, list[dict]] = defaultdict(list)
    for w in logs:
        muscles = [m for m in (w.muscle_groups or []) if m in MUSCLE_GROUP_CODES]
        by_day[w.trained_on].append(
            {
                "id": str(w.id),
                "source": "log",
                "title": w.activity_name,
                "duration_min": w.duration_min,
                "category": w.category.value,
                "intensity": w.intensity.value,
                "muscle_groups": muscles,
                "notes": w.notes,
            }
        )

    for comp, prog_title in program_rows:
        inferred = infer_muscle_groups(prog_title or "", WorkoutCategory.STRENGTH)
        by_day[comp.completed_on].append(
            {
                "id": f"prog-{comp.id}",
                "source": "program",
                "title": f"{prog_title} — Ngày {comp.day_number}",
                "duration_min": comp.minutes_done or 20,
                "category": "program",
                "intensity": "moderate",
                "muscle_groups": inferred,
                "notes": None,
            }
        )

    days_out: list[dict] = []
    total_sessions = 0
    total_minutes = 0
    for d in sorted(by_day.keys()):
        entries = by_day[d]
        day_mins = sum(e["duration_min"] for e in entries)
        day_muscles: list[str] = []
        for e in entries:
            for m in e["muscle_groups"]:
                if m not in day_muscles:
                    day_muscles.append(m)
        total_sessions += len(entries)
        total_minutes += day_mins
        days_out.append(
            {
                "date": d,
                "sessions_count": len(entries),
                "total_minutes": day_mins,
                "muscle_groups": day_muscles,
                "entries": entries,
            }
        )

    # Chuỗi ngày tập liên tiếp (streak) tính tới hôm nay hoặc hôm qua
    lookback = today - timedelta(days=90)
    recent_log_days = set(
        (
            await db.execute(
                select(WorkoutLog.trained_on).where(
                    WorkoutLog.user_id == user_id,
                    WorkoutLog.trained_on >= lookback,
                    WorkoutLog.trained_on <= today,
                )
            )
        ).scalars().all()
    )
    recent_prog_days = set(
        (
            await db.execute(
                select(ProgramDayCompletion.completed_on)
                .join(ProgramEnrollment, ProgramDayCompletion.enrollment_id == ProgramEnrollment.id)
                .where(
                    ProgramEnrollment.user_id == user_id,
                    ProgramDayCompletion.completed_on >= lookback,
                    ProgramDayCompletion.completed_on <= today,
                )
            )
        ).scalars().all()
    )
    all_recent = recent_log_days | recent_prog_days
    streak = 0
    cursor = today if today in all_recent else (today - timedelta(days=1) if (today - timedelta(days=1)) in all_recent else None)
    while cursor is not None and cursor in all_recent:
        streak += 1
        cursor -= timedelta(days=1)

    return {
        "month": month_key,
        "today": today,
        "start_date": start_day,
        "end_date": end_day,
        "trained_days_count": len(days_out),
        "total_sessions": total_sessions,
        "total_minutes": total_minutes,
        "current_streak_days": streak,
        "days": days_out,
    }
