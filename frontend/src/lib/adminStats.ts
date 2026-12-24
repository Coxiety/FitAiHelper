import { apiClient } from "./api-client";
import { STATS_DAYS, type StatsDays } from "./conversations";

// Khớp backend/api/schemas/admin_stats.py — chỉ số tổng hợp, không danh tính
export { STATS_DAYS };
export type { StatsDays };

/** Tên dòng gộp do backend trả (các mục có dưới 3 người hoặc ngoài top 5) — khác enum "other". */
export const OTHER_BUCKET = "Khác";
export const MIN_GROUP = 3;

export interface TopItem {
  name: string;
  count: number;
}

export interface UsersStats {
  total: number;
  excluded_admin: number;
  excluded_locked: number;
  new: number;
  active_7d: number;
  active_30d: number;
  series: { date: string; new: number }[];
}

export interface TrainingStats {
  sessions: number;
  minutes_known: number;
  sessions_without_minutes: number;
  avg_min_per_session: number | null;
  avg_sessions_per_user_week: number | null;
  users_with_session: number;
  enrollments: { active: number; completed: number; abandoned: number; completion_pct: number | null };
  by_category: TopItem[];
  top_programs: TopItem[];
  series: { date: string; sessions: number; minutes: number }[];
}

export interface NutritionStats {
  meals: number;
  users_logging: number;
  top_foods: TopItem[];
  series: { date: string; meals: number }[];
}

export interface SystemStats {
  foods: number;
  documents_indexed: number;
  documents_total: number;
  chat_sessions: number;
  chat_messages: number;
}

export interface OverviewStats {
  days: number;
  start: string;
  end: string;
  users: UsersStats;
  training: TrainingStats;
  nutrition: NutritionStats;
  system: SystemStats;
}

/** Enum workout_logs.category (backend models/training_progress.py) → nhãn tiếng Việt. */
export const WORKOUT_CATEGORY_LABELS: Record<string, string> = {
  cardio: "Cardio",
  strength: "Sức mạnh",
  mobility: "Linh hoạt / giãn cơ",
  sport: "Thể thao",
  other: "Khác",
};

export const adminStatsApi = {
  overview: (days: StatsDays) => apiClient.get<OverviewStats>(`/admin/stats/overview?days=${days}`),
};
