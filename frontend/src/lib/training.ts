import { apiClient } from "./api-client";
import type { HealthWarning } from "./medical";

export type GoalTag = "weight_loss" | "general" | "muscle_gain" | "endurance";
export type Level = "beginner" | "intermediate";
export type Category = "warmup" | "cardio" | "strength" | "core" | "cooldown";

export const GOAL_LABELS: Record<GoalTag, string> = {
  weight_loss: "Giảm cân",
  general: "Sức khoẻ chung",
  muscle_gain: "Tăng cơ",
  endurance: "Sức bền",
};
export const LEVEL_LABELS: Record<Level, string> = { beginner: "Người mới", intermediate: "Trung bình" };
export const CATEGORY_LABELS: Record<Category, string> = {
  warmup: "Khởi động",
  cardio: "Cardio",
  strength: "Sức mạnh",
  core: "Cơ trung tâm",
  cooldown: "Giãn cơ",
};

export interface ProgramSummary {
  slug: string;
  title: string;
  description: string;
  goal_tag: GoalTag;
  level: Level;
  intensity_label: string;
  duration_days: number;
  training_days: number;
  /** null khi không mục nào có thời lượng (không phải 0) */
  total_minutes: number | null;
  required_minutes: number | null;
  items_without_duration: number;
}

export interface ProgramDaySummary {
  day_number: number;
  is_rest: boolean;
  note: string | null;
  items_count: number;
  total_minutes: number | null;
  required_minutes: number | null;
  items_without_duration: number;
}

export interface CompletedDay {
  day_number: number;
  completed_on: string;
  /** null khi có mục bắt buộc thiếu thời lượng */
  minutes_done: number | null;
}

export interface Enrollment {
  id: string;
  program_slug: string;
  program_title: string;
  status: "active" | "completed" | "abandoned";
  started_on: string;
  ended_on: string | null;
  /** false khi chương trình tạm thời không khả dụng (đã về draft) */
  available: boolean;
  schedule_changed: boolean;
  message: string | null;
  training_days_total: number;
  training_days_done: number;
  completed_days: CompletedDay[];
  next_day: number | null;
}

export interface ProgramDetail extends ProgramSummary {
  days: ProgramDaySummary[];
  /** enrollment gần nhất của bạn với chương trình này */
  my_enrollment: Enrollment | null;
}

/** null (không phải 0) khi không có dữ liệu. */
export interface TrainingWeekSummary {
  week_start: string;
  week_end: string;
  completed_days: number | null;
  workout_sessions?: number | null;
  active_dates: number | null;
  total_minutes: number | null;
  days_without_minutes: number | null;
  series: { date: string; completed_days: number | null; minutes: number | null; days_without_minutes: number | null }[];
}

export type WorkoutLogCategory = "cardio" | "strength" | "mobility" | "sport" | "other";
export type WorkoutLogIntensity = "light" | "moderate" | "vigorous";

export const WORKOUT_CATEGORY_LABELS: Record<WorkoutLogCategory, string> = {
  cardio: "Cardio",
  strength: "Sức mạnh / Gym",
  mobility: "Giãn cơ / Yoga",
  sport: "Thể thao",
  other: "Khác",
};

export const WORKOUT_INTENSITY_LABELS: Record<WorkoutLogIntensity, string> = {
  light: "Nhẹ",
  moderate: "Vừa",
  vigorous: "Nặng",
};

export type MuscleGroupCode =
  | "chest"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "forearms"
  | "abs"
  | "upper_back"
  | "lower_back"
  | "glutes"
  | "quads"
  | "hamstrings"
  | "calves";

export const MUSCLE_GROUP_LABELS: Record<MuscleGroupCode, string> = {
  chest: "Ngực",
  shoulders: "Vai",
  biceps: "Bắp tay trước",
  triceps: "Tay sau",
  forearms: "Cẳng tay & lực nắm",
  abs: "Cơ lõi / Bụng",
  upper_back: "Lưng xô / Lưng trên",
  lower_back: "Lưng dưới",
  glutes: "Mông",
  quads: "Đùi trước",
  hamstrings: "Đùi sau",
  calves: "Bắp chân",
};

export interface CuratedExercise {
  id: string;
  name: string;
  pattern: string;
  track: "calisthenics" | "weights" | "cardio" | "mobility" | string;
  level: string;
  equipment_code: string;
  equipment: string;
  impact: string;
  spine_load: string;
  notes: string;
  primary_muscles: MuscleGroupCode[];
  secondary_muscles: MuscleGroupCode[];
  default_sets: number;
  default_reps: string;
  est_min_per_set: number;
}

export interface DailyWorkoutPlan {
  focus: "auto" | "full_body" | "upper" | "lower" | "calisthenics" | "weights" | string;
  recommended_level: Level;
  recommended_exercise_count: number;
  recommended_sets_per_exercise: number;
  recommended_duration_min: number;
  recommended_intensity: WorkoutLogIntensity;
  rationale: string;
  profile_equipment: string[];
  safety_restrictions: string[];
  health_warnings: HealthWarning[];
  primary_muscles: MuscleGroupCode[];
  secondary_muscles: MuscleGroupCode[];
  muscle_labels: Record<string, string>;
  recommended_exercises: CuratedExercise[];
  all_exercises: CuratedExercise[];
}

export interface WorkoutLogItem {
  id: string;
  trained_on: string;
  activity_name: string;
  category: WorkoutLogCategory;
  duration_min: number;
  intensity: WorkoutLogIntensity;
  notes: string | null;
  muscle_groups?: MuscleGroupCode[];
  created_at: string;
}

export interface WorkoutLogsResponse {
  start_date: string;
  end_date: string;
  items: WorkoutLogItem[];
}

export interface WorkoutLogCreateInput {
  activity_name: string;
  duration_min: number;
  category: WorkoutLogCategory;
  intensity: WorkoutLogIntensity;
  trained_on?: string;
  notes?: string;
  muscle_groups?: MuscleGroupCode[];
}

export interface DayItem {
  position: number;
  label: string;
  video_title: string;
  channel: string | null;
  category: Category | null;
  duration_min: number | null;
  required: boolean;
  url: string;
  youtube_id: string;
}

export interface ProgramDay {
  program_slug: string;
  program_title: string;
  goal_tag: GoalTag;
  duration_days: number;
  day_number: number;
  is_rest: boolean;
  note: string | null;
  total_minutes: number | null;
  required_minutes: number | null;
  items_without_duration: number;
  items: DayItem[];
}

/** Server đã chuẩn hoá url; client chỉ mở link đúng dạng này (phòng thủ thêm một lớp). */
const SAFE_YOUTUBE = /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/;
export const isSafeYoutubeUrl = (url: string) => SAFE_YOUTUBE.test(url);

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Ảnh xem trước của video; null khi youtube_id không hợp lệ (khi đó không hiện ảnh). */
export const youtubeThumbUrl = (id: string | null | undefined): string | null =>
  id && YOUTUBE_ID_RE.test(id) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Chuỗi thời lượng; "" khi không mục nào có thời lượng (khi đó chỉ hiện số bài). */
export function minutesText(total: number | null, required: number | null, withoutDuration: number): string {
  if (total === null) return "";
  let text = `${total} phút`;
  if (required === null) text += " (bài bắt buộc chưa có thời lượng)";
  else if (required !== total) text += ` (bắt buộc ${required} phút)`;
  if (withoutDuration > 0) text += `, chưa tính ${withoutDuration} bài chưa có thời lượng`;
  return text;
}

/** "3 bài · 32 phút ..." hoặc chỉ "3 bài" khi không có thời lượng. */
export function itemsText(count: number, total: number | null, required: number | null, withoutDuration: number) {
  const minutes = minutesText(total, required, withoutDuration);
  return minutes ? `${count} bài · ${minutes}` : `${count} bài`;
}

export const trainingApi = {
  list: () => apiClient.get<ProgramSummary[]>("/training/programs"),
  get: (slug: string) => apiClient.get<ProgramDetail>(`/training/programs/${encodeURIComponent(slug)}`),
  day: (slug: string, n: number) =>
    apiClient.get<ProgramDay>(`/training/programs/${encodeURIComponent(slug)}/days/${n}`),
  current: () => apiClient.get<{ enrollment: Enrollment | null }>("/training/enrollments/current"),
  start: (slug: string, replace: boolean) =>
    apiClient.post<Enrollment>(`/training/enrollments${replace ? "?replace=true" : ""}`, { program_slug: slug }),
  complete: (enrollmentId: string, n: number) =>
    apiClient.post<Enrollment>(`/training/enrollments/${enrollmentId}/days/${n}/complete`, {}),
  uncomplete: (enrollmentId: string, n: number) =>
    apiClient.delete<Enrollment>(`/training/enrollments/${enrollmentId}/days/${n}`),
  summary: () => apiClient.get<TrainingWeekSummary>("/training/summary"),
  listWorkouts: (params?: { date?: string; week_start?: string }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set("date", params.date);
    if (params?.week_start) qs.set("week_start", params.week_start);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<WorkoutLogsResponse>(`/training/logs${suffix}`);
  },
  createWorkout: (data: WorkoutLogCreateInput) => apiClient.post<WorkoutLogItem>("/training/logs", data),
  deleteWorkout: (id: string) => apiClient.delete<void>(`/training/logs/${id}`),
  dailyPlan: (focus = "auto", equipmentText?: string) => {
    const q = new URLSearchParams({ focus });
    if (equipmentText && equipmentText.trim()) q.set("equipment_text", equipmentText.trim());
    return apiClient.get<DailyWorkoutPlan>(`/training/daily-plan?${q.toString()}`);
  },
  calendar: (month?: string) => {
    const q = month ? `?month=${encodeURIComponent(month)}` : "";
    return apiClient.get<TrainingCalendar>(`/training/calendar${q}`);
  },
};

export interface CalendarEntry {
  id: string;
  source: "log" | "program" | string;
  title: string;
  duration_min: number;
  category: string;
  intensity: string;
  muscle_groups: MuscleGroupCode[];
  notes: string | null;
}

export interface CalendarDaySummary {
  date: string;
  sessions_count: number;
  total_minutes: number;
  muscle_groups: MuscleGroupCode[];
  entries: CalendarEntry[];
}

export interface TrainingCalendar {
  month: string;
  today: string;
  start_date: string;
  end_date: string;
  trained_days_count: number;
  total_sessions: number;
  total_minutes: number;
  current_streak_days: number;
  days: CalendarDaySummary[];
}

export type Experience = "regular" | "new";

export interface RecommendedProgram {
  slug: string;
  title: string;
  duration_days: number;
  level: Level;
  goal_tag: GoalTag;
}

/** Gợi ý do luật phía server tính từ hồ sơ; primary null thì chỉ hiện câu lý do. */
export interface Recommendation {
  primary: RecommendedProgram | null;
  alternative: RecommendedProgram | null;
  reason_code: string;
  reason: string;
  notes: string[];
  experience: Experience | null;
  /** Hồ sơ có bệnh lý: chỉ gợi ý mức người mới, cần gặp bác sĩ trước khi tập */
  needs_medical_clearance: boolean;
  /** Cảnh báo tập luyện và chung theo bệnh (chữ, không lọc bài); banner ở TrainingShell đã hiện từ GET /profile */
  health_warnings: HealthWarning[];
}

export const recommendationApi = {
  get: (experience: Experience | null) =>
    apiClient.get<Recommendation>(`/training/recommendation${experience ? `?experience=${experience}` : ""}`),
};

export function friendlyTrainingError(err: any, fallback: string): string {
  if ((err?.status === 409 || err?.status === 422 || err?.status === 404) && typeof err?.message === "string") {
    return err.message;
  }
  return fallback;
}
