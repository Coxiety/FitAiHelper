import { DAILY_PLAN_TIMEOUT_MS } from "@/config";

import { apiClient, request, TIMEOUT_MESSAGE } from "./client";
import type { HealthWarning } from "./types/medical";
import type { Level } from "./types/training";

/** Bảng màu mở rộng đồng bộ giao diện gốc của duytanjr (#15803d / #f9fafb) mà không sửa ui.tsx. */
export const extraPalette = {
  line: "#e5e7eb",
  canvas: "#f9fafb",
  pureWhite: "#ffffff",
  brandSoft: "#dcfce7",
  surfaceMuted: "#f3f4f6",
  calo: "#7c3aed",
  fat: "#d97706",
  protein: "#15803d",
  subtle: "#9ca3af",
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

export type WorkoutLogCategory = "cardio" | "strength" | "mobility" | "sport" | "other";
export type WorkoutLogIntensity = "light" | "moderate" | "vigorous";

export const WORKOUT_CATEGORY_LABELS: Record<WorkoutLogCategory, string> = {
  cardio: "Cardio",
  strength: "Sức mạnh",
  mobility: "Giãn cơ / Linh hoạt",
  sport: "Thể thao",
  other: "Khác",
};

export const WORKOUT_INTENSITY_LABELS: Record<WorkoutLogIntensity, string> = {
  light: "Nhẹ",
  moderate: "Vừa",
  vigorous: "Mạnh",
};

export interface ExerciseSource {
  label: string;
  url: string;
}

export interface CuratedExercise {
  id: string;
  name: string;
  pattern: string;
  track: "calisthenics" | "weights" | "weights_machines" | "cardio" | "mobility" | string;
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
  /** Link "Xem hướng dẫn": video YouTube riêng hoặc link tìm kiếm YouTube theo tên bài (server tạo) */
  video_url?: string;
  sources?: ExerciseSource[];
}

/** Tập mã bài tập có mô hình 3D trên web (khớp EXERCISE_3D ở frontend/src/lib/exercise3d.ts). */
export const EXERCISE_3D_IDS: ReadonlySet<string> = new Set([
  "bw_squat",
  "pushup",
  "plank",
  "chair_squat",
  "goblet_squat",
  "band_squat",
  "lunge",
  "calf_raise",
  "glute_bridge",
  "march_in_place",
  "db_curl",
  "band_row",
  "band_chest_press",
  "db_rdl",
  "jump_squat",
  "overhead_triceps_ext",
  "dead_bug",
  "db_floor_press",
  "bench_db_press",
  "barbell_bench_press",
  "deadlift",
  "wall_pushup",
  "cat_cow",
  "bird_dog",
  "db_row_supported",
  "kb_swing",
  "seated_leg_curl",
  "lat_pulldown",
  "leg_press",
  "bench_dip",
  "band_pullup_row",
  "pull_up",
  "dip",
  "burpee",
]);

/** Tập pose có mô hình 3D ở phần khởi động / giãn cơ (khớp GUIDED_STEP_3D ở frontend/src/lib/exercise3d.ts). */
export const GUIDED_3D_POSES: ReadonlySet<string> = new Set([
  "neck_tilt",
  "overhead_reach",
  "cat_cow",
  "child_pose",
  "neck_roll",
  "shoulder_roll",
  "hip_circle",
  "knee_bend",
  "ankle_raise",
]);

export const hasExercise3d = (id: string): boolean => EXERCISE_3D_IDS.has(id);
export const hasGuided3d = (pose: string): boolean => GUIDED_3D_POSES.has(pose);

export interface DailyWorkoutPlan {
  focus: string;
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
  sources?: ExerciseSource[];
  source_note?: string;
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

/** `timeoutMessage` (tuỳ chọn): câu riêng khi app hết thời gian chờ; mất mạng vẫn dùng `fallback`. */
export function friendlyTrainingError(err: unknown, fallback: string, timeoutMessage?: string): string {
  const e = err as { status?: number; message?: unknown } | null;
  if (timeoutMessage && e?.status === 0 && e?.message === TIMEOUT_MESSAGE) return timeoutMessage;
  if ((e?.status === 409 || e?.status === 422 || e?.status === 404) && typeof e?.message === "string") {
    return e.message;
  }
  return fallback;
}

export const trainingExtrasApi = {
  dailyPlan: (focus = "auto", equipmentText?: string, refresh = false) => {
    const q = new URLSearchParams({ focus });
    if (equipmentText && equipmentText.trim()) q.set("equipment_text", equipmentText.trim());
    if (refresh) q.set("refresh", "true");
    return request<DailyWorkoutPlan>(`/training/daily-plan?${q.toString()}`, { timeoutMs: DAILY_PLAN_TIMEOUT_MS });
  },
  calendar: (month?: string) => {
    const q = month ? `?month=${encodeURIComponent(month)}` : "";
    return apiClient.get<TrainingCalendar>(`/training/calendar${q}`);
  },
  listWorkouts: (params?: { date?: string; week_start?: string }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set("date", params.date);
    if (params?.week_start) qs.set("week_start", params.week_start);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<WorkoutLogsResponse>(`/training/logs${suffix}`);
  },
  createWorkout: (data: WorkoutLogCreateInput) => apiClient.post<WorkoutLogItem>("/training/logs", data),
  deleteWorkout: (id: string) => apiClient.delete<void>(`/training/logs/${id}`),
};
