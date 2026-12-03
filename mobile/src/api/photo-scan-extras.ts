import { apiClient } from "./client";
import type { MealType } from "./types/meals";

/** Màu mở rộng đồng bộ theme #15803d / #f9fafb của duytanjr mà không sửa ui.tsx. */
export const scanPalette = {
  calo: "#7c3aed",
  protein: "#15803d",
  fat: "#d97706",
  carb: "#0e7490",
  brandSoft: "#dcfce7",
  brandMid: "#22c55e",
  line: "#e5e7eb",
  canvas: "#f9fafb",
  pureWhite: "#ffffff",
  surfaceMuted: "#f3f4f6",
  subtle: "#9ca3af",
};

export interface DetectedFoodItem {
  display_name: string;
  query_vi: string;
  grams: number;
  matched: boolean;
  food_id: number | null;
  food_name_vi: string | null;
  energy_kcal: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
  note: string | null;
}

export type PhotoType = "dish" | "nutrition_label" | "weight_scale" | "non_food";

export interface ScaleReadingInfo {
  weight_kg: number;
  raw_value: number;
  unit: "kg" | "lb";
}

export interface NutritionLabelInfo {
  product_name: string;
  serving_size_text: string;
  serving_grams: number;
  energy_kcal: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
  fiber_g: number | null;
}

export interface AnalyzeMealPhotoResult {
  photo_type: PhotoType;
  meal_type: MealType;
  items: DetectedFoodItem[];
  nutrition_label: NutritionLabelInfo | null;
  scale_reading: ScaleReadingInfo | null;
  notes: string;
  disclaimer: string;
  total_kcal: number;
  total_protein_g: number;
  total_fat_g: number;
  total_carb_g: number;
}

export function analyzeSmartPhoto(
  uri: string,
  mimeType = "image/jpeg",
  fileName = "meal_photo.jpg",
  caption?: string,
): Promise<AnalyzeMealPhotoResult> {
  const form = new FormData();
  form.append("file", {
    uri,
    type: mimeType || "image/jpeg",
    name: fileName || "meal_photo.jpg",
  } as unknown as Blob);
  if (caption && caption.trim()) {
    form.append("caption", caption.trim());
  }
  return apiClient.postForm<AnalyzeMealPhotoResult>("/meals/analyze-smart", form, 70_000);
}
