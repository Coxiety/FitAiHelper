/**
 * Danh sách xem lại sau khi quét ảnh (giống phần quét ảnh của frontend/src/lib/meals.ts, lát G10/G11).
 * Chỉ là trạng thái giao diện: không dòng nào được lưu cho tới khi người dùng bấm "Lưu".
 */
import {
  MAX_GRAMS,
  scalePreview,
  type FoodSearchItem,
  type PhotoDishOption,
  type PhotoItem,
} from "@/api/types/meals";
import { parseGrams } from "@/lib/grams";

export interface PhotoDraftRow {
  key: string;
  /** Mô tả dòng: tên thành phần (hoặc tên món gộp) */
  label: string;
  item: PhotoItem | null;
  /** Mục sẽ lưu: chọn sẵn khi status = match; các trạng thái khác người dùng tự chọn qua "Đổi" */
  chosen: FoodSearchItem | null;
  gramsText: string;
  /** false = người dùng bấm "Bỏ" */
  include: boolean;
  saved: boolean;
}

export function buildPhotoDraft(items: PhotoItem[]): PhotoDraftRow[] {
  return items.map((item, i) => ({
    key: `${i}-${item.query}`,
    label: item.query,
    item,
    chosen: item.status === "match" ? item.food : null,
    gramsText: String(item.estimated_grams),
    include: true,
    saved: false,
  }));
}

/** Một dòng cho món gộp (thay cho các thành phần); số gam lấy theo khẩu phần ghi trong tên nếu có. */
export function buildDishRow(dish: PhotoDishOption): PhotoDraftRow {
  return {
    key: `dish-${dish.food.id}`,
    label: dish.food.name_vi,
    item: null,
    chosen: dish.food,
    gramsText: String(dish.serving_grams ?? 100),
    include: true,
    saved: false,
  };
}

/** Các bước của nút ± số gam. */
export const GRAM_STEPS = [-25, -10, 10, 25] as const;

/** Cộng bước vào số gam đang nhập; kẹp trong 1–5000; ô trống / sai coi như 0. */
export function stepGrams(text: string, delta: number): string {
  const current = parseGrams(text) ?? 0;
  const next = Math.min(MAX_GRAMS, Math.max(1, Math.round((current + delta) * 10) / 10));
  return String(next);
}

/** Dòng sẽ được lưu khi bấm "Lưu": không bị bỏ, đã chọn mục, số gam hợp lệ, chưa lưu trước đó. */
export function rowReady(row: PhotoDraftRow): boolean {
  return row.include && !row.saved && row.chosen !== null && parseGrams(row.gramsText) !== null;
}

/** Tổng kcal của bữa (xem trước): các dòng không bị bỏ, đã chọn mục và có số gam hợp lệ (kể cả dòng đã lưu).
 *  missing = số dòng có mục nhưng mục không có số liệu năng lượng; pending = số dòng chưa chọn mục / số gam sai. */
export function photoMealTotal(rows: PhotoDraftRow[]): { kcal: number; counted: number; missing: number; pending: number } {
  let kcal = 0;
  let counted = 0;
  let missing = 0;
  let pending = 0;
  for (const row of rows) {
    if (!row.include) continue;
    const grams = parseGrams(row.gramsText);
    if (row.chosen === null || grams === null) {
      pending += 1;
      continue;
    }
    const value = scalePreview(row.chosen.per_100g.energy_kcal, grams);
    if (value === null) {
      missing += 1;
      continue;
    }
    kcal += value;
    counted += 1;
  }
  return { kcal: Math.round(kcal), counted, missing, pending };
}

/** Lựa chọn trong "Đổi": mục khớp trước, mục gần giống (thực phẩm khác) tách riêng. */
export function splitOptions(options: FoodSearchItem[]): { matches: FoodSearchItem[]; similar: FoodSearchItem[] } {
  return { matches: options.filter((o) => !o.is_suggestion), similar: options.filter((o) => o.is_suggestion) };
}
