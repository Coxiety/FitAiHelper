import { apiClient } from "./client";
import type {
  DailyWorkoutPlan,
  Enrollment,
  Experience,
  ProgramDay,
  ProgramDetail,
  ProgramSummary,
  Recommendation,
  TrainingCalendar,
  WorkoutLogCreateInput,
  WorkoutLogItem,
  WorkoutLogsResponse,
} from "./types/training";

/** Tương đương trainingApi/recommendationApi (frontend/src/lib/training.ts), trừ summary (ở api/overview.ts). */
export const trainingApi = {
  list: () => apiClient.get<ProgramSummary[]>("/training/programs"),
  get: (slug: string) => apiClient.get<ProgramDetail>(`/training/programs/${encodeURIComponent(slug)}`),
  day: (slug: string, n: number) =>
    apiClient.get<ProgramDay>(`/training/programs/${encodeURIComponent(slug)}/days/${n}`),
  current: () => apiClient.get<{ enrollment: Enrollment | null }>("/training/enrollments/current"),
  start: (slug: string, replace: boolean) =>
    apiClient.post<Enrollment>(`/training/enrollments${replace ? "?replace=true" : ""}`, { program_slug: slug }),
  complete: (enrollmentId: string, n: number) =>
    apiClient.post<Enrollment>(
      `/training/enrollments/${encodeURIComponent(enrollmentId)}/days/${n}/complete`,
      {},
    ),
  uncomplete: (enrollmentId: string, n: number) =>
    apiClient.delete<Enrollment>(`/training/enrollments/${encodeURIComponent(enrollmentId)}/days/${n}`),
  recommendation: (experience: Experience | null) =>
    apiClient.get<Recommendation>(`/training/recommendation${experience ? `?experience=${experience}` : ""}`),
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
