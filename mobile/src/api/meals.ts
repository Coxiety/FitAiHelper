import { apiClient } from "./client";
import {
  BROWSE_PAGE_SIZE,
  type AnalyzeMealPhotoResult,
  type DailySummary,
  type DayMeals,
  type FoodBrowsePage,
  type FoodSearchResult,
  type LabelAnalysis,
  type LabelMealCreate,
  type MealEntry,
  type MealType,
  type PhotoAnalysis,
  type PhotoScanStatus,
} from "./types/meals";

/** Máy chủ còn gọi mô hình (tối đa 45 giây) sau khi nhận ảnh. */
const PHOTO_TIMEOUT_MS = 70_000;

/** Tương đương foodsApi/mealsApi của frontend/src/lib/meals.ts. */
export const foodsApi = {
  search: (q: string, signal?: AbortSignal) =>
    apiClient.get<FoodSearchResult>(`/foods?q=${encodeURIComponent(q)}`, signal),
  browse: (params: { group?: string | null; page?: number; pageSize?: number; signal?: AbortSignal }, signal?: AbortSignal) => {
    const parts = [`page=${params.page ?? 1}`, `page_size=${params.pageSize ?? BROWSE_PAGE_SIZE}`];
    if (params.group) parts.push(`group=${encodeURIComponent(params.group)}`);
    return apiClient.get<FoodBrowsePage>(`/foods/browse?${parts.join("&")}`, signal ?? params.signal);
  },
};

export const mealsApi = {
  list: (date: string, signal?: AbortSignal) => apiClient.get<DayMeals>(`/meals?date=${date}`, signal),
  summary: (date: string, signal?: AbortSignal) =>
    apiClient.get<DailySummary>(`/meals/summary?date=${date}`, signal),
  create: (data: { food_id: number; grams: number; meal_type: MealType; eaten_on: string }) =>
    apiClient.post<MealEntry>("/meals", data),
  createFromLabel: (data: LabelMealCreate) => apiClient.post<MealEntry>("/meals/from-label", data),
  update: (id: string, data: { grams?: number; meal_type?: MealType }) =>
    apiClient.patch<MealEntry>(`/meals/${encodeURIComponent(id)}`, data),
  remove: (id: string) => apiClient.delete<void>(`/meals/${encodeURIComponent(id)}`),
  /** Nhận diện đa chế độ (món ăn / nhãn Nutrition Facts / mặt cân) — dùng cho scan-meal & body-metrics. */
  analyzePhoto: (uri: string, mimeType = "image/jpeg", fileName = "meal.jpg", caption?: string) => {
    const formData = new FormData();
    formData.append("file", { uri, name: fileName, type: mimeType } as unknown as Blob);
    if (caption && caption.trim()) {
      formData.append("caption", caption.trim());
    }
    return apiClient.postForm<AnalyzeMealPhotoResult>("/meals/analyze-smart", formData, PHOTO_TIMEOUT_MS);
  },
};

/** Quét ảnh bữa ăn: đồng ý gửi ảnh, lượt còn lại, nhận diện (giống photoApi của frontend/src/lib/meals.ts). */
export const photoApi = {
  status: (signal?: AbortSignal) => apiClient.get<PhotoScanStatus>("/meals/photo-consent", signal),
  consent: () => apiClient.put<PhotoScanStatus>("/meals/photo-consent", { consent: true }),
  revoke: () => apiClient.delete<PhotoScanStatus>("/meals/photo-consent"),
  /** `uri` là tệp ảnh tạm do expo-image-picker trả (app không tự lưu ảnh ở đâu khác). */
  analyze: (photo: { uri: string; mimeType: string; name: string }) => {
    const form = new FormData();
    // React Native: phần tệp là { uri, name, type }. postForm gửi qua XMLHttpRequest (expo/fetch không nhận dạng này)
    form.append("file", { uri: photo.uri, name: photo.name, type: photo.mimeType } as unknown as Blob);
    return apiClient.postForm<PhotoAnalysis>("/meals/analyze-photo", form, PHOTO_TIMEOUT_MS);
  },
};

/** Quét nhãn dinh dưỡng (giống labelApi của frontend/src/lib/meals.ts). Đồng ý và lượt dùng chung với photoApi. */
export const labelApi = {
  /** Gửi ảnh qua XMLHttpRequest (postForm), như quét ảnh: expo/fetch không nhận phần tệp { uri, name, type }. */
  analyze: (photo: { uri: string; mimeType: string; name: string }) => {
    const form = new FormData();
    form.append("file", { uri: photo.uri, name: photo.name, type: photo.mimeType } as unknown as Blob);
    return apiClient.postForm<LabelAnalysis>("/meals/analyze-label", form, PHOTO_TIMEOUT_MS);
  },
  save: (data: LabelMealCreate) => apiClient.post<MealEntry>("/meals/from-label", data),
};
