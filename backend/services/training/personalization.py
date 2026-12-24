"""Cá nhân hóa tập luyện, nhận diện thiết bị, thay thế bài tập linh hoạt và kiểm tra an toàn bệnh lý.

Tất cả logic lọc/chặn an toàn và đối chiếu thiết bị chạy bằng quy tắc thuần trên dữ liệu hồ sơ +
kho bài tập/chương trình đã duyệt (không để LLM tự bịa bài tập hoặc bỏ qua chốt chặn y tế).
"""
from __future__ import annotations

import re
import unicodedata
import uuid
from dataclasses import dataclass
from urllib.parse import quote_plus

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.profile import EQUIPMENT_CODES, EQUIPMENT_LABELS, UserProfile
from models.training_progress import MUSCLE_GROUP_LABELS
from services.health_rules import declared_conditions, health_warnings
from services.metrics_service import calculate_bmi
from services.training.recommend import (
    BEGINNER,
    INTERMEDIATE,
    TRAINING_WARNING_DOMAINS,
    recommendation_for_user,
)


def _norm(text: str) -> str:
    replaced = text.replace("đ", "d").replace("Đ", "d").lower()
    decomposed = "".join(
        ch for ch in unicodedata.normalize("NFD", replaced)
        if unicodedata.category(ch) != "Mn"
    )
    cleaned = re.sub(r"[^a-z0-9]+", " ", decomposed).strip()
    return f" {cleaned} " if cleaned else " "


_EQUIPMENT_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("gym_full", ("phong gym", "phong tap", "may tap", "ta don", "smith", "cable", "gym", "full gym")),
    ("dumbbells", ("ta don", "ta tay", "hai qua ta", "cap ta", "dumbbell", "dumbbells")),
    ("kettlebell", ("ta am", "kettlebell", "kb")),
    ("resistance_bands", ("day khang luc", "day dan hoi", "day cao su", "mini band", "band", "resistance band")),
    ("pullup_bar", ("xa don", "thanh xa", "pull up bar", "pullup bar")),
    ("bench", ("ghe tap", "ghe ta", "bench")),
    ("mat", ("tham tap", "tham yoga", "tham", "yoga mat")),
    ("bodyweight", ("khong dung cu", "khong co dung cu", "khong thiet bi", "tay khong", "o nha", "tai nha", "bodyweight", "khong ta")),
)


def detect_equipment_from_text(text: str | None) -> list[str]:
    """Tự động nhận diện danh sách thiết bị tập luyện từ mô tả tiếng Việt hoặc tiếng Anh."""
    if not text or not text.strip():
        return []
    n = _norm(text)
    found: list[str] = []
    # Xử lý riêng "tạ đơn" vs "tạ đòn" sau chuẩn hoá: bản gốc giữ phân biệt "đơn" và "đòn"
    raw_lower = text.lower()
    has_barbell = "tạ đòn" in raw_lower or "ta don` " in raw_lower or "barbell" in raw_lower
    has_dumbbell = "tạ đơn" in raw_lower or "tạ tay" in raw_lower or "dumbbell" in raw_lower

    for code, phrases in _EQUIPMENT_KEYWORDS:
        if code == "gym_full" and not has_barbell and "ta don" in n and not any(
            p in n for p in ("phong gym", "phong tap", "may tap", "cable", "gym")
        ):
            continue
        if code == "dumbbells" and has_barbell and not has_dumbbell and "dumbbell" not in n and "ta tay" not in n:
            continue
        for p in phrases:
            if f" {p} " in n:
                if code not in found:
                    found.append(code)
                break
    return found


def expand_accessible_equipment(codes: list[str] | tuple[str, ...]) -> set[str]:
    """Chuẩn hoá thiết bị thực tế: luôn tập được bài bodyweight; gym_full mở khoá thêm tạ & ghế."""
    accessible = {"bodyweight"}
    for c in codes:
        if c in EQUIPMENT_CODES:
            accessible.add(c)
    if "gym_full" in accessible:
        accessible.update({"dumbbells", "kettlebell", "bench", "pullup_bar", "resistance_bands", "mat"})
    return accessible


@dataclass(frozen=True)
class ExerciseOption:
    id: str
    name_vi: str
    pattern: str          # squat | hinge | push | pull | arm | core | cardio | mobility
    level: str            # beginner | intermediate
    equipment: str        # mã trong EQUIPMENT_CODES
    impact: str           # none | low | high
    spine_load: str       # low | moderate | high
    cardio_caution: bool  # True nếu gắng sức cực đại / nhịp tim tăng đột biến
    notes_vi: str
    track: str = "calisthenics"  # calisthenics | weights_machines | mobility
    primary_muscles: tuple[str, ...] = ()
    secondary_muscles: tuple[str, ...] = ()
    # Nguồn: xem docs/NGUON_SO_LIEU.md mục a (số hiệp) và mục b (số lần);
    # est_min_per_set là ước lượng của nhóm, xem mục g.
    default_sets: int = 3
    default_reps: str = "10–12 lần"
    est_min_per_set: float = 2.0
    video_url: str = ""  # link video hướng dẫn cụ thể (YouTube); trống → dùng link tìm kiếm (exercise_video_url)


YOUTUBE_SEARCH_URL = "https://www.youtube.com/results?search_query="
VIDEO_SEARCH_SUFFIX = " hướng dẫn đúng kỹ thuật"


def exercise_video_url(ex: ExerciseOption) -> str:
    """Link "Xem hướng dẫn": video_url riêng nếu có; không thì link tìm kiếm YouTube theo tên bài.

    Từ khoá chỉ lấy phần tên TRƯỚC dấu "(" đầu tiên (bỏ phần ngoặc cho gọn) + " hướng dẫn đúng kỹ thuật",
    mã hoá URL (dấu tiếng Việt → %xx, dấu cách → +)."""
    if ex.video_url.strip():
        return ex.video_url.strip()
    name = ex.name_vi.split("(", 1)[0].strip() or ex.name_vi.strip()
    return YOUTUBE_SEARCH_URL + quote_plus(name + VIDEO_SEARCH_SUFFIX)


_ACE_LIBRARY_URL = "https://www.acefitness.org/resources/everyone/exercise-library/"
_COMPENDIUM_COND_URL = "https://pacompendium.com/conditioning-exercise"
_COMPENDIUM_WALK_URL = "https://pacompendium.com/walking"
_ACSM_2009_URL = "https://pubmed.ncbi.nlm.nih.gov/19204579/"
_ACSM_2011_URL = "https://pubmed.ncbi.nlm.nih.gov/21694556/"
_ACSM_2016_URL = "https://pubmed.ncbi.nlm.nih.gov/26891166/"
_ACSM_2026_URL = "https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/"
_ISSN_2017_URL = "https://pubmed.ncbi.nlm.nih.gov/28919842/"
_NSCA_2019_URL = "https://www.unm.edu/~lkravitz/Article%20folder/NSCApositionstand.html"
_NHS_STRENGTH_URL = "https://www.nhs.uk/live-well/exercise/strength-exercises/"
_NHS_SITTING_URL = "https://www.nhs.uk/live-well/exercise/sitting-exercises/"

_ACE_LIBRARY_SRC = ("ACE Exercise Library", _ACE_LIBRARY_URL)
_ACSM_2026_SRC = ("ACSM 2026", _ACSM_2026_URL)
_NHS_STRENGTH_SRC = ("UK NHS (Strength)", _NHS_STRENGTH_URL)
_NHS_SITTING_SRC = ("UK NHS (Sitting)", _NHS_SITTING_URL)


def _ace(slug: str, label: str) -> tuple[str, str]:
    return (f"ACE ({label})", f"{_ACE_LIBRARY_URL}{slug}")


def _comp_cond(code: str, met: str) -> tuple[str, str]:
    return (f"2024 Compendium ({code} · {met} METs)", _COMPENDIUM_COND_URL)


def _comp_walk(code: str, met: str) -> tuple[str, str]:
    return (f"2024 Compendium ({code} · {met} METs)", _COMPENDIUM_WALK_URL)


_EXERCISE_SOURCES: dict[str, tuple[tuple[str, str], ...]] = {
    "wall_pushup": (_ace("13/bent-knee-push-up/", "Bent-Knee Push-Up"), _comp_cond("02056", "3.0"), _NHS_STRENGTH_SRC),
    "pushup": (_ace("41/push-ups/", "Push-Ups"), _comp_cond("02022", "3.8")),
    "band_pullup_row": (_ACE_LIBRARY_SRC, _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "pull_up": (_ace("191/pull-ups/", "Pull-Ups"), _comp_cond("02022", "3.8")),
    "chair_squat": (_ACE_LIBRARY_SRC, _comp_cond("02340", "2.8"), _NHS_STRENGTH_SRC),
    "bw_squat": (_ace("135/bodyweight-squat/", "Bodyweight Squat"), _comp_cond("02056", "3.0"), _NHS_STRENGTH_SRC),
    "lunge": (_ace("8/forward-lunge/", "Forward Lunge"), _comp_cond("02022", "3.8")),
    "bench_dip": (_ACE_LIBRARY_SRC, _comp_cond("02056", "3.0")),
    "dip": (_ACE_LIBRARY_SRC, _comp_cond("02022", "3.8")),
    "plank": (_ace("32/front-plank/", "Front Plank"), _comp_cond("02024", "2.8")),
    "bird_dog": (_ace("14/bird-dog/", "Bird-Dog"), _comp_cond("02030", "3.5")),
    "dead_bug": (_ace("supine-dead-bug/", "Supine Dead Bug"), _comp_cond("02024", "2.8")),
    "glute_bridge": (_ace("49/glute-bridge/", "Glute Bridge"), _comp_cond("02030", "3.5")),
    "calf_raise": (_ace("73/standing-calf-raises-wall/", "Standing Calf Raises"), _comp_cond("02056", "3.0"), _NHS_STRENGTH_SRC),
    "barbell_bench_press": (_ace("19/chest-press/", "Chest Press"), _comp_cond("02050", "6.0"), _ACSM_2026_SRC),
    "db_floor_press": (_ACE_LIBRARY_SRC, _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "bench_db_press": (_ace("19/chest-press/", "Chest Press"), _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "deadlift": (_ace("6/deadlift/", "Deadlift"), _comp_cond("02052", "5.0")),
    "db_rdl": (_ACE_LIBRARY_SRC, _comp_cond("02052", "5.0")),
    "lat_pulldown": (_ace("158/seated-lat-pulldown/", "Seated Lat Pulldown"), _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "db_row_supported": (_ace("12/bent-over-row/", "Bent-Over Row"), _comp_cond("02054", "3.5")),
    "db_curl": (_ace("70/bicep-curl/", "Bicep Curl"), _comp_cond("02054", "3.5"), _NHS_STRENGTH_SRC),
    "overhead_triceps_ext": (_ace("74/triceps-extension/", "Triceps Extension"), _comp_cond("02054", "3.5")),
    "goblet_squat": (_ace("362/goblet-squat/", "Goblet Squat"), _comp_cond("02052", "5.0")),
    "band_squat": (_ACE_LIBRARY_SRC, _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "band_chest_press": (_ACE_LIBRARY_SRC, _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "band_row": (_ACE_LIBRARY_SRC, _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "leg_press": (_ace("154/seated-leg-press-exercise/", "Seated Leg Press"), _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "seated_leg_curl": (_ACE_LIBRARY_SRC, _comp_cond("02054", "3.5"), _ACSM_2026_SRC),
    "kb_swing": (_ACE_LIBRARY_SRC, _comp_cond("02058", "9.8")),
    "march_in_place": (_ACE_LIBRARY_SRC, _comp_walk("17150", "2.3"), _NHS_SITTING_SRC),
    "jump_squat": (_ace("116/squat-jumps/", "Squat Jumps"), _comp_cond("02214", "11.0")),
    "burpee": (_ACE_LIBRARY_SRC, _comp_cond("02214", "11.0")),
    "cat_cow": (_ace("cat-cow/", "Cat-Cow"), _comp_cond("02150", "2.3")),
}

DAILY_PLAN_SOURCES: tuple[dict[str, str], ...] = (
    {"label": "ACE Exercise Library", "url": _ACE_LIBRARY_URL},
    {"label": "ACSM 2009", "url": _ACSM_2009_URL},
    {"label": "ACSM 2011", "url": _ACSM_2011_URL},
    {"label": "ACSM 2016", "url": _ACSM_2016_URL},
    {"label": "ACSM 2026", "url": _ACSM_2026_URL},
    {"label": "ISSN 2017", "url": _ISSN_2017_URL},
    {"label": "NSCA 2019", "url": _NSCA_2019_URL},
    {"label": "2024 Adult Compendium", "url": _COMPENDIUM_COND_URL},
    {"label": "UK NHS", "url": _NHS_STRENGTH_URL},
)

DAILY_PLAN_SOURCE_NOTE = (
    "Kỹ thuật & phân loại dụng cụ/nhóm cơ đối chiếu ACE Exercise Library; số hiệp/lần theo ACSM "
    "(≥ 60 tuổi theo NSCA); nhiên liệu trước tập theo cân nặng (1 g carb/kg, 0,25 g đạm/kg) tham chiếu "
    "ACSM 2016 & ISSN 2017; MET theo 2024 Compendium; lọc chấn thương & ước lượng phút là quy ước an toàn của ứng dụng."
)


def exercise_sources_for_id(ex_id: str) -> list[dict[str, str]]:
    """Trả về danh sách nguồn tham chiếu (label, url) tương ứng bài tập."""
    return [{"label": label, "url": url} for label, url in _EXERCISE_SOURCES.get(ex_id, ())]


# default_sets / default_reps từng bài: nguồn xem docs/NGUON_SO_LIEU.md mục a, b;
# est_min_per_set từng bài: lựa chọn thiết kế của nhóm, xem mục g.
CURATED_EXERCISES: tuple[ExerciseOption, ...] = (
    # ── Calisthenics cơ bản ──────────────────────────────────────────────────
    ExerciseOption(
        "wall_pushup", "Chống đẩy tựa tường / chống gối (Push-up nhẹ)", "push", BEGINNER, "bodyweight",
        "none", "low", False,
        "Biến thể nhẹ nhàng của Push-up cho người mới hoặc người có bệnh khớp/tim mạch.",
        track="calisthenics", primary_muscles=("chest",), secondary_muscles=("shoulders", "triceps", "abs"),
        default_sets=3, default_reps="8–12 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=aHzE5lmQeps",
    ),
    ExerciseOption(
        "pushup", "Push-up (Chống đẩy tiêu chuẩn)", "push", INTERMEDIATE, "bodyweight",
        "none", "low", False,
        "Rèn lực ngực, vai trước, tay sau và cơ lõi; hít thở đều, không nín thở.",
        track="calisthenics", primary_muscles=("chest",), secondary_muscles=("shoulders", "triceps", "abs"),
        default_sets=3, default_reps="10–15 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=sRpMzXzTLLo",
    ),
    ExerciseOption(
        "band_pullup_row", "Kéo lưng dây kháng lực / Inverted Row trợ lực", "pull", BEGINNER, "resistance_bands",
        "none", "low", False,
        "Biến thể nhập môn thay Pull-up khi chưa kéo xà được, an toàn cho lưng xô và tay trước.",
        track="calisthenics", primary_muscles=("upper_back",), secondary_muscles=("biceps", "forearms"),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=Fl0UMfdEzsE",
    ),
    ExerciseOption(
        "pull_up", "Pull-up / Chin-up (Kéo xà đơn)", "pull", INTERMEDIATE, "pullup_bar",
        "none", "low", False,
        "Phát triển lưng xô, bắp tay trước và lực nắm; có thể giữ tĩnh trên xà hoặc dùng dây hỗ trợ.",
        track="calisthenics", primary_muscles=("upper_back",), secondary_muscles=("biceps", "forearms", "abs"),
        default_sets=3, default_reps="6–10 lần", est_min_per_set=2.5,
        video_url="https://www.youtube.com/watch?v=-YDt5jrTezA",
    ),
    ExerciseOption(
        "chair_squat", "Chair Squat (Đứng lên ngồi xuống ghế)", "squat", BEGINNER, "bodyweight",
        "none", "low", False,
        "Giảm áp lực khớp gối và cột sống, an toàn cho người mới và bệnh cơ xương khớp.",
        track="calisthenics", primary_muscles=("quads", "glutes"), secondary_muscles=("hamstrings",),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=gST_9kPV9q4",
    ),
    ExerciseOption(
        "bw_squat", "Bodyweight Squat (Squat trọng lượng cơ thể)", "squat", BEGINNER, "bodyweight",
        "low", "low", False,
        "Xây dựng sức mạnh đùi trước, đùi sau và mông; giữ lưng trung tính.",
        track="calisthenics", primary_muscles=("quads", "glutes"), secondary_muscles=("hamstrings", "abs"),
        default_sets=3, default_reps="12–15 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=ZLJBfYF_oO0",
    ),
    ExerciseOption(
        "lunge", "Lunge (Chùng chân tại chỗ / tiến bước)", "squat", INTERMEDIATE, "bodyweight",
        "low", "low", False,
        "Xây dựng sức mạnh đùi trước, mông, đùi sau và cải thiện thăng bằng.",
        track="calisthenics", primary_muscles=("quads", "glutes"), secondary_muscles=("hamstrings", "calves"),
        default_sets=3, default_reps="10 lần/chân", est_min_per_set=2.2,
        video_url="https://www.youtube.com/watch?v=ASdqJoDPMHA",
    ),
    ExerciseOption(
        "bench_dip", "Chair / Bench Dip (Đẩy tay sau với ghế vững)", "push", BEGINNER, "bodyweight",
        "none", "low", False,
        "Rèn tay sau và vai trước tại nhà với ghế chắc chắn.",
        track="calisthenics", primary_muscles=("triceps",), secondary_muscles=("chest", "shoulders"),
        default_sets=3, default_reps="8–12 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=mD10se_DlEs",
    ),
    ExerciseOption(
        "dip", "Parallel Bar Dip (Đẩy xà kép)", "push", INTERMEDIATE, "pullup_bar",
        "none", "low", False,
        "Tập trung ngực dưới, vai trước và tay sau; kiểm soát độ sâu khớp vai.",
        track="calisthenics", primary_muscles=("chest", "triceps"), secondary_muscles=("shoulders",),
        default_sets=3, default_reps="8–12 lần", est_min_per_set=2.5,
        video_url="https://www.youtube.com/watch?v=OzoRaUrvuXY&t=166s",
    ),
    ExerciseOption(
        "plank", "Plank (Giữ tấm ván ổn định cơ lõi)", "core", BEGINNER, "mat",
        "none", "low", False,
        "Tăng độ ổn định cơ lõi (core) và sức bền thân người; hít thở đều (không nín thở).",
        track="calisthenics", primary_muscles=("abs",), secondary_muscles=("lower_back", "shoulders"),
        default_sets=3, default_reps="30–45 giây", est_min_per_set=1.5,
        video_url="https://www.youtube.com/watch?v=ZUZ0mXQFgvE",
    ),
    ExerciseOption(
        "bird_dog", "Bird-Dog (Chống sấp duỗi tay chân chéo)", "core", BEGINNER, "mat",
        "none", "low", False,
        "Ổn định cột sống an toàn tuyệt đối, không gập xoắn thắt lưng.",
        track="calisthenics", primary_muscles=("abs", "lower_back"), secondary_muscles=("glutes", "shoulders"),
        default_sets=3, default_reps="10 lần/bên", est_min_per_set=1.8,
        video_url="https://www.youtube.com/watch?v=Ks1pIg9TMqA",
    ),
    ExerciseOption(
        "dead_bug", "Dead Bug (Nằm ngửa hạ tay chân chéo)", "core", BEGINNER, "mat",
        "none", "low", False,
        "Giữ thắt lưng áp sát thảm, rất an toàn cho người đau lưng.",
        track="calisthenics", primary_muscles=("abs",), secondary_muscles=("lower_back",),
        default_sets=3, default_reps="10 lần/bên", est_min_per_set=1.8,
        video_url="https://www.youtube.com/watch?v=PtVZwabQcsk",
    ),
    ExerciseOption(
        "glute_bridge", "Glute Bridge (Nâng hông trên thảm)", "hinge", BEGINNER, "mat",
        "none", "low", False,
        "Kích hoạt cơ mông và đùi sau nhẹ nhàng, giảm tải cột sống thắt lưng.",
        track="calisthenics", primary_muscles=("glutes",), secondary_muscles=("hamstrings", "lower_back"),
        default_sets=3, default_reps="12–15 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=7ubNxfWNiXw",
    ),
    ExerciseOption(
        "calf_raise", "Standing Calf Raise (Nhón bắp chân)", "squat", BEGINNER, "bodyweight",
        "none", "low", False,
        "Tăng sức bền bắp chân và ổn định cổ chân.",
        track="calisthenics", primary_muscles=("calves",), secondary_muscles=(),
        default_sets=3, default_reps="15–20 lần", est_min_per_set=1.5,
        video_url="https://www.youtube.com/watch?v=7HOSxJQddLU",
    ),

    # ── Top bài tập Tạ & Máy tập cơ bản ──────────────────────────────────────
    ExerciseOption(
        "barbell_bench_press", "Barbell Bench Press (Đẩy ngực ngang tạ đòn)", "push", INTERMEDIATE, "gym_full",
        "none", "low", False,
        "Bài đẩy nền tảng cho cơ ngực, tay sau và vai trước; luôn kiểm soát nhịp thở khi đẩy.",
        track="weights_machines", primary_muscles=("chest",), secondary_muscles=("triceps", "shoulders"),
        default_sets=4, default_reps="8–10 lần", est_min_per_set=2.5,
        video_url="https://www.youtube.com/watch?v=QQYaRhMLDuo",
    ),
    ExerciseOption(
        "db_floor_press", "Dumbbell Floor Press (Đẩy ngực tạ đơn trên thảm)", "push", BEGINNER, "dumbbells",
        "none", "low", False,
        "Biến thể đẩy ngực tạ đơn giới hạn biên độ, an toàn cho khớp vai khi tập tại nhà.",
        track="weights_machines", primary_muscles=("chest",), secondary_muscles=("triceps", "shoulders"),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=OgVpx5Pe86A",
    ),
    ExerciseOption(
        "bench_db_press", "Dumbbell Bench Press (Đẩy ngực ghế phẳng tạ đơn)", "push", INTERMEDIATE, "bench",
        "none", "low", False,
        "Tăng biên độ chuyển động phát triển cơ ngực với tạ đơn và ghế tập.",
        track="weights_machines", primary_muscles=("chest",), secondary_muscles=("triceps", "shoulders"),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.2,
        video_url="https://www.youtube.com/watch?v=WQyillhbcT4",
    ),
    ExerciseOption(
        "deadlift", "Barbell Deadlift (Nâng tạ đòn toàn thân)", "hinge", INTERMEDIATE, "gym_full",
        "none", "high", True,
        "Tác động mạnh vào lưng dưới, mông, đùi sau và lực nắm; ưu tiên tuyệt đối giữ lưng trung lập.",
        track="weights_machines", primary_muscles=("lower_back", "glutes", "hamstrings"),
        secondary_muscles=("upper_back", "forearms", "quads"),
        default_sets=3, default_reps="6–8 lần", est_min_per_set=3.0,
        video_url="https://www.youtube.com/watch?v=T26d9EeZcYw",
    ),
    ExerciseOption(
        "db_rdl", "Dumbbell Romanian Deadlift (Đẩy hông tạ đơn)", "hinge", INTERMEDIATE, "dumbbells",
        "none", "moderate", False,
        "Tập trung mông và đùi sau với mức tạ vừa phải, giữ lưng thẳng suốt động tác.",
        track="weights_machines", primary_muscles=("hamstrings", "glutes"), secondary_muscles=("lower_back", "forearms"),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.2,
        video_url="https://www.youtube.com/watch?v=qGlHlgOqNss",
    ),
    ExerciseOption(
        "lat_pulldown", "Lat Pulldown (Kéo cáp lưng rộng)", "pull", BEGINNER, "gym_full",
        "none", "low", False,
        "Dễ kiểm soát kỹ thuật để xây dựng độ rộng lưng xô và tay trước trước khi kéo xà nặng.",
        track="weights_machines", primary_muscles=("upper_back",), secondary_muscles=("biceps", "shoulders", "forearms"),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.2,
        video_url="https://www.youtube.com/watch?v=DkwKrtM8yZE",
    ),
    ExerciseOption(
        "db_row_supported", "One-Arm Dumbbell Row (Kéo tạ đơn một tay)", "pull", BEGINNER, "dumbbells",
        "none", "low", False,
        "Chống một tay giúp giảm tải thắt lưng, tập trung cơ lưng giữa và xô.",
        track="weights_machines", primary_muscles=("upper_back",), secondary_muscles=("biceps", "forearms", "lower_back"),
        default_sets=3, default_reps="10–12 lần/tay", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=vbechsUCn24",
    ),
    ExerciseOption(
        "db_curl", "Dumbbell Curl (Cuốn tạ đơn bắp tay trước)", "arm", BEGINNER, "dumbbells",
        "none", "low", False,
        "Cô lập bắp tay trước và cẳng tay, tránh vung thân người lấy đà.",
        track="weights_machines", primary_muscles=("biceps",), secondary_muscles=("forearms",),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=1.8,
        video_url="https://www.youtube.com/watch?v=NxWovtao0Lg",
    ),
    ExerciseOption(
        "overhead_triceps_ext", "Overhead Triceps Extension (Duỗi tạ tay sau qua đầu)", "arm", BEGINNER, "dumbbells",
        "none", "low", False,
        "Cô lập đầu dài cơ tay sau để hoàn thiện nhóm cơ tay; giữ khuỷu tay ổn định.",
        track="weights_machines", primary_muscles=("triceps",), secondary_muscles=("shoulders",),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=1.8,
        video_url="https://www.youtube.com/watch?v=qfKoQyz5FNY",
    ),
    ExerciseOption(
        "goblet_squat", "Goblet Squat (Squat ôm tạ đơn / tạ ấm)", "squat", INTERMEDIATE, "dumbbells",
        "low", "moderate", False,
        "Giữ tạ trước ngực giúp giữ lưng thẳng hơn so với gánh tạ sau lưng.",
        track="weights_machines", primary_muscles=("quads", "glutes"), secondary_muscles=("hamstrings", "abs"),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.2,
        video_url="https://www.youtube.com/watch?v=HBUyn9dXKZU",
    ),
    ExerciseOption(
        "band_squat", "Resistance Band Squat (Squat dây kháng lực)", "squat", BEGINNER, "resistance_bands",
        "low", "low", False,
        "Tăng kháng lực đùi/mông nhẹ nhàng không nén dọc cột sống.",
        track="weights_machines", primary_muscles=("quads", "glutes"), secondary_muscles=("hamstrings",),
        default_sets=3, default_reps="12–15 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=duP-UZsfOaQ",
    ),
    ExerciseOption(
        "band_chest_press", "Resistance Band Chest Press (Đẩy ngực dây kháng lực)", "push", BEGINNER, "resistance_bands",
        "none", "low", False,
        "Kháng lực êm, dễ kiểm soát khớp vai cho người mới.",
        track="weights_machines", primary_muscles=("chest",), secondary_muscles=("triceps", "shoulders"),
        default_sets=3, default_reps="12–15 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=POx0bVn823Q",
    ),
    ExerciseOption(
        "band_row", "Resistance Band Row (Kéo lưng dây kháng lực)", "pull", BEGINNER, "resistance_bands",
        "none", "low", False,
        "Tăng sức mạnh lưng trên và cải thiện tư thế mà không gây nén cột sống.",
        track="weights_machines", primary_muscles=("upper_back",), secondary_muscles=("biceps", "forearms"),
        default_sets=3, default_reps="12–15 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=pCEZ2_oMNH8",
    ),
    ExerciseOption(
        "leg_press", "Leg Press Machine (Đạp chân máy có tựa lưng)", "squat", BEGINNER, "gym_full",
        "none", "low", False,
        "Ổn định lưng trên ghế máy, tập đùi trước và mông an toàn.",
        track="weights_machines", primary_muscles=("quads", "glutes"), secondary_muscles=("hamstrings",),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.2,
        video_url="https://www.youtube.com/watch?v=2bS49E5I-Qo",
    ),
    ExerciseOption(
        "seated_leg_curl", "Seated Leg Curl Machine (Cuốn đùi sau ngồi máy)", "hinge", BEGINNER, "gym_full",
        "none", "low", False,
        "Cô lập gân kheo an toàn trên máy tập.",
        track="weights_machines", primary_muscles=("hamstrings",), secondary_muscles=("calves",),
        default_sets=3, default_reps="10–12 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=xvF3djA1pqo",
    ),
    ExerciseOption(
        "kb_swing", "Kettlebell Swing (Vung tạ ấm)", "hinge", INTERMEDIATE, "kettlebell",
        "low", "high", True,
        "Nhịp tim tăng nhanh và đòi hỏi kiểm soát thắt lưng chặt; tránh nếu đau lưng hoặc bệnh tim mạch.",
        track="weights_machines", primary_muscles=("glutes", "hamstrings"), secondary_muscles=("lower_back", "shoulders", "abs"),
        default_sets=3, default_reps="15 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=7qPLl4bSEDU",
    ),

    # ── Cardio & Giãn cơ an toàn ─────────────────────────────────────────────
    ExerciseOption(
        "march_in_place", "Cardio đi bộ tại chỗ / Step Touch không nhảy", "cardio", BEGINNER, "bodyweight",
        "none", "low", False,
        "Cardio ít tác động, phù hợp người đau khớp hoặc tim mạch mức nhẹ-vừa.",
        track="mobility", primary_muscles=("quads", "calves"), secondary_muscles=("glutes", "hamstrings"),
        default_sets=3, default_reps="3 phút/hiệp", est_min_per_set=3.2,
        video_url="https://www.youtube.com/watch?v=0JROAaEiWgA",
    ),
    ExerciseOption(
        "jump_squat", "Jump Squat (Bật nhảy Squat)", "squat", INTERMEDIATE, "bodyweight",
        "high", "high", True,
        "Tác động bật nhảy cao — tự động loại bỏ nếu có bệnh cơ xương khớp hoặc tim mạch.",
        track="calisthenics", primary_muscles=("quads", "glutes"), secondary_muscles=("calves", "hamstrings"),
        default_sets=3, default_reps="10 lần", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=tZSYZdtbONc",
    ),
    ExerciseOption(
        "burpee", "Burpee (Bật nhảy toàn thân cường độ cao)", "cardio", INTERMEDIATE, "bodyweight",
        "high", "high", True,
        "Cường độ rất cao + nhảy mạnh — cần tránh nếu đau khớp/cột sống hoặc tim mạch.",
        track="calisthenics", primary_muscles=("chest", "quads", "abs"), secondary_muscles=("shoulders", "triceps", "glutes", "calves"),
        default_sets=3, default_reps="8–10 lần", est_min_per_set=2.2,
        video_url="https://www.youtube.com/watch?v=bTh6KWfW-r8",
    ),
    ExerciseOption(
        "cat_cow", "Cat-Cow & Thở chậm giãn cột sống", "mobility", BEGINNER, "mat",
        "none", "low", False,
        "Giải phóng căng cứng lưng vai và điều hoà nhịp tim.",
        track="mobility", primary_muscles=("lower_back", "upper_back"), secondary_muscles=("abs", "shoulders"),
        default_sets=2, default_reps="8–10 nhịp chậm", est_min_per_set=2.0,
        video_url="https://www.youtube.com/watch?v=vuyUwtHl694",
    ),
)


def _infer_pattern_and_ease(text: str | None) -> tuple[str | None, bool, bool]:
    """Đọc phản hồi khó/đau/mệt hoặc tên nhóm bài tập từ người dùng."""
    if not text:
        return None, False, False
    n = _norm(text)
    wants_easier = any(k in n for k in ("kho", "met", "dau", "nang qua", "khong lam duoc", "nhe hon", "thay the", "doi bai"))
    wants_harder = any(k in n for k in ("de qua", "nang cao", "tang do kho", "nang hon"))
    pattern = None
    for pat, kws in (
        ("squat", ("squat", "chan", "dui", "goi")),
        ("hinge", ("deadlift", "mong", "lung duoi", "hip hinge", "glute")),
        ("push", ("chong day", "push up", "pushup", "nguc", "vai")),
        ("pull", ("keo", "row", "xa don", "lung")),
        ("core", ("bung", "core", "plank", "eo")),
        ("cardio", ("cardio", "hiit", "chay", "burpee", "nhay", "dot mo")),
        ("mobility", ("gian co", "tho", "khoi dong", "yoga")),
    ):
        if any(f" {kw} " in n for kw in kws):
            pattern = pat
            break
    return pattern, wants_easier, wants_harder


_INJURY_REGION_RULES: tuple[tuple[str, tuple[str, ...], re.Pattern[str], str], ...] = (
    (
        "upper_limb",
        (
            "gay tay", "dau tay", "chan thuong tay", "bo bot tay", "bong gan co tay",
            "co tay", "ban tay", "cang tay", "canh tay", "khuyu tay", "khuu tay",
            "bap tay", "ngon tay", "dau vai", "trat vai", "khop vai", "xuong don",
            "broken arm", "fractured arm", "arm injury", "wrist", "elbow", "shoulder",
        ),
        re.compile(r"\b(?:canh tay|cang tay|co tay|ban tay|khuyu tay|khuu tay|tay|vai)\b.{0,12}\b(?:gay|dau|trat|bong|chan thuong|bo bot|sung)\b"),
        "Ghi chú có chấn thương vùng tay/vai: đã tự động loại bỏ bài tập dùng lực tay, chống tay hoặc cầm tạ; hãy hỏi bác sĩ trước khi tập.",
    ),
    (
        "lower_limb",
        (
            "gay chan", "dau chan", "chan thuong chan", "bo bot chan", "bong gan co chan",
            "co chan", "ban chan", "bap chan", "dau dui", "chan thuong goi", "gay xuong chan",
            "achilles", "broken leg", "fractured leg", "leg injury", "ankle", "foot injury",
        ),
        re.compile(r"\b(?:chan|co chan|ban chan|dui)\b.{0,12}\b(?:gay|dau|trat|bong|chan thuong|bo bot|sung)\b"),
        "Ghi chú có chấn thương vùng chân/cổ chân: đã tự động loại bỏ bài tập đứng chịu tải chân, squat và bật nhảy; hãy hỏi bác sĩ trước khi tập.",
    ),
    (
        "lower_back",
        (
            "dau lung", "that lung", "thoat vi dia dem", "thoat vi", "dau cot song",
            "cot song", "back pain", "lower back", "herniated disc", "sciatica",
        ),
        re.compile(r"\b(?:lung|cot song)\b.{0,12}\b(?:dau|thoat vi|chan thuong)\b"),
        "Ghi chú có đau lưng/cột sống: đã loại bỏ bài tập dồn tải lên cột sống; hãy hỏi bác sĩ trước khi tập.",
    ),
)

_UPPER_LIMB_EQUIPMENT = frozenset({"dumbbells", "kettlebell", "bench", "pullup_bar", "resistance_bands"})
_UPPER_LIMB_BODYWEIGHT_IDS = frozenset({"plank", "bird_dog", "dead_bug", "cat_cow", "burpee", "deadlift"})
_LOWER_LIMB_FLOOR_IDS = frozenset({"plank", "pushup", "bird_dog", "dead_bug", "cat_cow", "burpee"})
_LOWER_LIMB_MUSCLES = frozenset({"quads", "hamstrings", "glutes", "calves"})


def detect_injury_regions(*texts: str | None) -> tuple[str, ...]:
    """Nhận diện vùng chấn thương từ ghi chú bệnh lý (medical_notes) hoặc phản hồi người dùng."""
    found: list[str] = []
    for text in texts:
        if not text or not text.strip():
            continue
        n = _norm(text)
        for region, phrases, pattern, _ in _INJURY_REGION_RULES:
            if region in found:
                continue
            if any(f" {p} " in n for p in phrases) or pattern.search(n):
                found.append(region)
    return tuple(found)


def _exercise_loads_injury_region(ex: ExerciseOption, region: str) -> bool:
    if region == "upper_limb":
        return (
            ex.pattern in ("push", "pull", "arm")
            or ex.equipment in _UPPER_LIMB_EQUIPMENT
            or ex.id in _UPPER_LIMB_BODYWEIGHT_IDS
        )
    if region == "lower_limb":
        muscles = set(ex.primary_muscles) | set(ex.secondary_muscles)
        return (
            ex.pattern in ("squat", "hinge", "cardio")
            or ex.id in _LOWER_LIMB_FLOOR_IDS
            or bool(_LOWER_LIMB_MUSCLES & muscles)
        )
    if region == "lower_back":
        return ex.spine_load in ("high", "moderate")
    return False


def filter_safe_exercises(
    *,
    accessible_equipment: set[str],
    max_level: str,
    conditions: list[str],
    pattern: str | None = None,
    injury_regions: tuple[str, ...] = (),
) -> tuple[list[ExerciseOption], list[str]]:
    """Lọc bài tập tương thích thiết bị, giới hạn độ khó, an toàn bệnh lý và vùng chấn thương."""
    cond_set = set(declared_conditions(conditions))
    msk = "musculoskeletal" in cond_set
    cardio = bool(cond_set & {"cardiovascular", "hypertension", "stroke"})
    injury_set = set(injury_regions)
    restrictions: list[str] = []
    if msk:
        restrictions.append("Tránh bài bật nhảy tác động mạnh (jump/burpee) và bài dồn tải cao lên cột sống.")
    if cardio:
        restrictions.append("Giữ cường độ nhẹ-vừa, tránh gắng sức tối đa/HIIT và không nín thở (Valsalva); dừng ngay nếu đau ngực hoặc khó thở.")
    for region, _, _, msg in _INJURY_REGION_RULES:
        if region in injury_set:
            restrictions.append(msg)

    matched: list[ExerciseOption] = []
    for ex in CURATED_EXERCISES:
        if pattern and ex.pattern != pattern:
            continue
        if max_level == BEGINNER and ex.level != BEGINNER:
            continue
        if ex.equipment not in accessible_equipment:
            continue
        if msk and (ex.impact == "high" or ex.spine_load == "high"):
            continue
        if cardio and (ex.cardio_caution or ex.impact == "high"):
            continue
        if any(_exercise_loads_injury_region(ex, reg) for reg in injury_set):
            continue
        matched.append(ex)
    return matched, restrictions


async def save_user_equipment(db: AsyncSession, user_id: uuid.UUID, equipment_codes: list[str]) -> list[str]:
    """Lưu danh sách thiết bị đã nhận diện vào hồ sơ người dùng (trong SAVEPOINT)."""
    clean = [c for c in dict.fromkeys(equipment_codes) if c in EQUIPMENT_CODES]
    async with db.begin_nested():
        profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
        if profile is not None:
            merged = list(dict.fromkeys([*(profile.available_equipment or []), *clean]))
            profile.available_equipment = merged
            await db.flush()
            return merged
    return clean


async def personalize_training_for_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    equipment_text: str | None = None,
    feedback_text: str | None = None,
    experience: str | None = None,
    save_equipment: bool = True,
) -> dict:
    """Phân tích thiết bị, gợi ý chương trình/bài tập thay thế và kiểm tra an toàn cho trợ lý AI."""
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
    stored_eq = list(profile.available_equipment or ()) if profile else []
    detected_eq = detect_equipment_from_text(equipment_text)
    if save_equipment and detected_eq and profile is not None:
        effective_eq = await save_user_equipment(db, user_id, detected_eq)
    else:
        effective_eq = list(dict.fromkeys([*stored_eq, *detected_eq]))

    accessible = expand_accessible_equipment(effective_eq)
    conditions = declared_conditions(profile.medical_conditions if profile else ())
    injury_regions = detect_injury_regions(
        getattr(profile, "medical_notes", None) if profile else None,
        feedback_text,
    )

    base_rec = await recommendation_for_user(db, user_id, experience)
    pattern, wants_easier, _ = _infer_pattern_and_ease(feedback_text)

    primary = base_rec.get("primary")
    if conditions or injury_regions or wants_easier or (primary and primary.get("level") == BEGINNER):
        allowed_level = BEGINNER
    else:
        allowed_level = INTERMEDIATE

    exercises, safety_notes = filter_safe_exercises(
        accessible_equipment=accessible,
        max_level=allowed_level,
        conditions=conditions,
        pattern=pattern,
        injury_regions=injury_regions,
    )

    daily_plan = build_daily_workout_plan(profile, extra_equipment=detected_eq)

    return {
        "detected_equipment": [EQUIPMENT_LABELS[c] for c in detected_eq if c in EQUIPMENT_LABELS],
        "profile_equipment": [EQUIPMENT_LABELS[c] for c in effective_eq if c in EQUIPMENT_LABELS],
        "recommended_program": primary,
        "alternative_program": base_rec.get("alternative"),
        "needs_medical_clearance": base_rec.get("needs_medical_clearance", False),
        "safety_restrictions": safety_notes,
        "health_warnings": base_rec.get("health_warnings") or health_warnings(conditions, TRAINING_WARNING_DOMAINS),
        "daily_plan": {
            "recommended_exercise_count": daily_plan["recommended_exercise_count"],
            "recommended_sets_per_exercise": daily_plan["recommended_sets_per_exercise"],
            "recommended_duration_min": daily_plan["recommended_duration_min"],
            "rationale": daily_plan["rationale"],
            "primary_muscles": daily_plan["primary_muscles"],
            "secondary_muscles": daily_plan["secondary_muscles"],
            "recommended_exercises": daily_plan["recommended_exercises"],
        },
        "compatible_exercises": [
            {
                "id": ex.id,
                "name": ex.name_vi,
                "pattern": ex.pattern,
                "level": ex.level,
                "equipment": EQUIPMENT_LABELS.get(ex.equipment, ex.equipment),
                "impact": ex.impact,
                "notes": ex.notes_vi,
                "primary_muscles": list(ex.primary_muscles),
                "secondary_muscles": list(ex.secondary_muscles),
                "default_sets": ex.default_sets,
                "default_reps": ex.default_reps,
            }
            for ex in exercises[:8]
        ],
    }


def _exercise_out(ex: ExerciseOption, sets_override: int | None = None) -> dict:
    sets = sets_override if sets_override is not None else ex.default_sets
    return {
        "id": ex.id,
        "name": ex.name_vi,
        "pattern": ex.pattern,
        "track": ex.track,
        "level": ex.level,
        "equipment_code": ex.equipment,
        "equipment": EQUIPMENT_LABELS.get(ex.equipment, ex.equipment),
        "impact": ex.impact,
        "spine_load": ex.spine_load,
        "notes": ex.notes_vi,
        "primary_muscles": list(ex.primary_muscles),
        "secondary_muscles": list(ex.secondary_muscles),
        "default_sets": sets,
        "default_reps": ex.default_reps,
        "est_min_per_set": ex.est_min_per_set,
        "video_url": exercise_video_url(ex),
        "sources": exercise_sources_for_id(ex.id),
    }


def build_daily_workout_plan(
    profile: UserProfile | None,
    *,
    focus: str = "auto",
    extra_equipment: list[str] | tuple[str, ...] = (),
) -> dict:
    """Tự động lập kế hoạch buổi tập hôm nay dựa trên hồ sơ sức khỏe (số bài, số set, thời lượng, nhóm cơ)."""
    conditions = declared_conditions(profile.medical_conditions if profile else ())
    injury_regions = detect_injury_regions(getattr(profile, "medical_notes", None) if profile else None)
    stored_eq = list(getattr(profile, "available_equipment", None) or ()) if profile else []
    effective_eq = list(dict.fromkeys([*stored_eq, *extra_equipment]))
    accessible = expand_accessible_equipment(effective_eq)

    bmi = None
    if profile and profile.height_cm and profile.weight_kg:
        try:
            bmi = calculate_bmi(profile.height_cm, profile.weight_kg)[0]
        except ValueError:
            bmi = None

    age = profile.age if profile else None
    activity = profile.activity_level if profile else None
    goal = profile.fitness_goal if profile else None
    # Ngưỡng tuổi 60: xem docs/NGUON_SO_LIEU.md mục e; BMI ≥ 30: mục j.
    is_caution = bool(
        conditions
        or injury_regions
        or (age is not None and age >= 60)
        or (bmi is not None and bmi >= 30.0)
        or activity in ("sedentary", "light", None)
    )
    max_level = BEGINNER if is_caution else INTERMEDIATE

    # Số bài và số set tự động theo hồ sơ sức khỏe
    # Giảm khối lượng từ 60 tuổi: nguồn xem docs/NGUON_SO_LIEU.md mục e;
    # các mức 3×2 / 4×3 / 5×3 là lựa chọn thiết kế của nhóm, xem mục g.
    if conditions or injury_regions or (age is not None and age >= 60) or (bmi is not None and bmi < 18.5):
        target_count = 3
        sets_per_ex = 2
        rec_intensity = "light"
    elif is_caution:
        target_count = 4
        sets_per_ex = 3
        rec_intensity = "moderate"
    elif goal == "muscle_gain":
        target_count = 5
        sets_per_ex = 3
        rec_intensity = "moderate"
    else:
        target_count = 4
        sets_per_ex = 3
        rec_intensity = "moderate"

    safe_pool, safety_notes = filter_safe_exercises(
        accessible_equipment=accessible,
        max_level=max_level,
        conditions=conditions,
        injury_regions=injury_regions,
    )
    # Toàn bộ kho an toàn theo thiết bị thực tế + đầy đủ danh mục (để user chọn thêm)
    all_safe_pool, _ = filter_safe_exercises(
        accessible_equipment=set(EQUIPMENT_CODES),
        max_level=INTERMEDIATE,
        conditions=(),
    )

    if focus == "calisthenics":
        pool = [e for e in safe_pool if e.track == "calisthenics" or e.pattern in ("core", "mobility")]
    elif focus == "weights":
        w_pool = [e for e in safe_pool if e.track == "weights_machines"]
        pool = w_pool or safe_pool
    elif focus == "upper":
        pool = [e for e in safe_pool if e.pattern in ("push", "pull", "arm", "core")]
    elif focus == "lower":
        pool = [e for e in safe_pool if e.pattern in ("squat", "hinge", "core")]
    else:
        pool = list(safe_pool)

    # Ưu tiên bài tương thích thiết bị cao hơn trước (nếu có khai báo tạ/gym thì xen kẽ bài tạ trước)
    has_weights = any(c in ("dumbbells", "kettlebell", "bench", "gym_full", "resistance_bands") for c in effective_eq)
    pool.sort(
        key=lambda e: (
            e.pattern == "mobility",
            0 if (has_weights and e.track == "weights_machines") else (0 if not has_weights and e.track == "calisthenics" else 1),
            0 if e.level == max_level else 1,
        )
    )

    # Chọn cân bằng theo từng nhóm chuyển động
    pattern_order = (
        ("push", "pull", "arm", "core", "mobility") if focus == "upper"
        else ("squat", "hinge", "core", "cardio", "mobility") if focus == "lower"
        else ("push", "pull", "squat", "hinge", "core", "arm", "cardio", "mobility")
    )
    chosen: list[ExerciseOption] = []
    seen_ids: set[str] = set()
    for pat in pattern_order:
        if len(chosen) >= target_count:
            break
        match = next((e for e in pool if e.pattern == pat and e.id not in seen_ids), None)
        if match:
            chosen.append(match)
            seen_ids.add(match.id)
    for e in pool:
        if len(chosen) >= target_count:
            break
        if e.id not in seen_ids:
            chosen.append(e)
            seen_ids.add(e.id)

    rec_items = [_exercise_out(ex, sets_override=sets_per_ex) for ex in chosen]
    # Lựa chọn thiết kế của nhóm (+4 phút, kẹp 12–90 phút), xem docs/NGUON_SO_LIEU.md mục g.
    est_minutes = (
        max(12, min(90, round(sum(sets_per_ex * ex.est_min_per_set for ex in chosen) + 4)))
        if chosen
        else 0
    )

    primary_muscles: list[str] = []
    secondary_muscles: list[str] = []
    for ex in chosen:
        for m in ex.primary_muscles:
            if m not in primary_muscles:
                primary_muscles.append(m)
        for m in ex.secondary_muscles:
            if m not in primary_muscles and m not in secondary_muscles:
                secondary_muscles.append(m)

    if not chosen and injury_regions:
        rationale_text = (
            "Không có bài tập phù hợp ở nhóm cơ này do ghi chú chấn thương hồ sơ; "
            "hãy chuyển nhóm cơ khác hoặc hỏi bác sĩ."
        )
    else:
        reason_parts = [f"Gợi ý {len(rec_items)} bài × {sets_per_ex} set (~{est_minutes} phút)"]
        if injury_regions and conditions:
            reason_parts.append("đã lọc an toàn theo bệnh lý và tránh vùng chấn thương ghi trong hồ sơ")
        elif injury_regions:
            reason_parts.append("đã lọc tránh vùng chấn thương ghi trong hồ sơ (cường độ nhẹ)")
        elif conditions:
            reason_parts.append("đã lọc an toàn theo bệnh lý tự khai báo (cường độ nhẹ-vừa, tránh xung lực mạnh)")
        elif is_caution:
            reason_parts.append("ưu tiên mức người mới phù hợp thể trạng hiện tại")
        else:
            reason_parts.append("cân bằng nhóm cơ đẩy – kéo – chân – lõi theo mục tiêu hồ sơ")
        rationale_text = "; ".join(reason_parts) + "."

    return {
        "focus": focus,
        "recommended_level": max_level,
        "recommended_exercise_count": len(rec_items),
        "recommended_sets_per_exercise": sets_per_ex,
        "recommended_duration_min": est_minutes,
        "recommended_intensity": rec_intensity,
        "rationale": rationale_text,
        "profile_equipment": [EQUIPMENT_LABELS[c] for c in effective_eq if c in EQUIPMENT_LABELS],
        "safety_restrictions": safety_notes,
        "health_warnings": health_warnings(conditions, TRAINING_WARNING_DOMAINS),
        "primary_muscles": primary_muscles,
        "secondary_muscles": secondary_muscles,
        "muscle_labels": MUSCLE_GROUP_LABELS,
        "recommended_exercises": rec_items,
        "all_exercises": [_exercise_out(ex) for ex in all_safe_pool],
        "sources": [dict(item) for item in DAILY_PLAN_SOURCES],
        "source_note": DAILY_PLAN_SOURCE_NOTE,
    }


async def build_daily_plan_for_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    focus: str = "auto",
    equipment_text: str | None = None,
    refresh: bool = False,
) -> dict:
    from services.training.ai_planner import enhance_daily_plan_with_ai

    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
    extra = detect_equipment_from_text(equipment_text)
    base_plan = build_daily_workout_plan(profile, focus=focus, extra_equipment=extra)
    return await enhance_daily_plan_with_ai(
        db,
        user_id,
        profile,
        base_plan,
        focus=focus,
        extra_equipment=extra,
        refresh=refresh,
    )
