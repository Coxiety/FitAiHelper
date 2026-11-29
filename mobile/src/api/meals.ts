import { apiClient } from "./client";
import type {
  AnalyzeMealPhotoResult,
  DailySummary,
  DayMeals,
  FoodBrowseResult,
  FoodSearchResult,
  LabelMealCreateInput,
  MealEntry,
  MealType,
} from "./types/meals";

/** Tương đương foodsApi/mealsApi của frontend/src/lib/meals.ts. */
export const foodsApi = {
  search: (q: string, signal?: AbortSignal) =>
    apiClient.get<FoodSearchResult>(`/foods?q=${encodeURIComponent(q)}`, signal),
  browse: (params?: { q?: string; group?: string; page?: number; pageSize?: number; signal?: AbortSignal }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.group) qs.set("group", params.group);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("page_size", String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<FoodBrowseResult>(`/foods/browse${suffix}`, params?.signal);
  },
};

export const mealsApi = {
  list: (date: string, signal?: AbortSignal) => apiClient.get<DayMeals>(`/meals?date=${date}`, signal),
  summary: (date: string, signal?: AbortSignal) =>
    apiClient.get<DailySummary>(`/meals/summary?date=${date}`, signal),
  create: (data: { food_id: number; grams: number; meal_type: MealType; eaten_on: string }) =>
    apiClient.post<MealEntry>("/meals", data),
  createFromLabel: (data: LabelMealCreateInput) => apiClient.post<MealEntry>("/meals/from-label", data),
  update: (id: string, data: { grams?: number; meal_type?: MealType }) =>
    apiClient.patch<MealEntry>(`/meals/${encodeURIComponent(id)}`, data),
  remove: (id: string) => apiClient.delete<void>(`/meals/${encodeURIComponent(id)}`),
  analyzePhoto: (uri: string, mimeType = "image/jpeg", fileName = "meal.jpg", caption?: string) => {
    const formData = new FormData();
    formData.append("file", { uri, name: fileName, type: mimeType } as unknown as Blob);
    if (caption && caption.trim()) {
      formData.append("caption", caption.trim());
    }
    return apiClient.postForm<AnalyzeMealPhotoResult>("/meals/analyze-photo", formData, 60_000);
  },
};
