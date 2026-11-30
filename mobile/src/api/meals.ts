import { apiClient } from "./client";
import {
  BROWSE_PAGE_SIZE,
  type DailySummary,
  type DayMeals,
  type FoodBrowsePage,
  type FoodSearchResult,
  type MealEntry,
  type MealType,
} from "./types/meals";

/** Tương đương foodsApi/mealsApi của frontend/src/lib/meals.ts. */
export const foodsApi = {
  search: (q: string, signal?: AbortSignal) =>
    apiClient.get<FoodSearchResult>(`/foods?q=${encodeURIComponent(q)}`, signal),
  browse: (params: { group?: string | null; page?: number; pageSize?: number }, signal?: AbortSignal) => {
    const parts = [`page=${params.page ?? 1}`, `page_size=${params.pageSize ?? BROWSE_PAGE_SIZE}`];
    if (params.group) parts.push(`group=${encodeURIComponent(params.group)}`);
    return apiClient.get<FoodBrowsePage>(`/foods/browse?${parts.join("&")}`, signal);
  },
};

export const mealsApi = {
  list: (date: string, signal?: AbortSignal) => apiClient.get<DayMeals>(`/meals?date=${date}`, signal),
  summary: (date: string, signal?: AbortSignal) =>
    apiClient.get<DailySummary>(`/meals/summary?date=${date}`, signal),
  create: (data: { food_id: number; grams: number; meal_type: MealType; eaten_on: string }) =>
    apiClient.post<MealEntry>("/meals", data),
  update: (id: string, data: { grams?: number; meal_type?: MealType }) =>
    apiClient.patch<MealEntry>(`/meals/${encodeURIComponent(id)}`, data),
  remove: (id: string) => apiClient.delete<void>(`/meals/${encodeURIComponent(id)}`),
};
