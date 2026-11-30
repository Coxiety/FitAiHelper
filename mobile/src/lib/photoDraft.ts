/**
 * Danh sách xem lại sau khi quét ảnh (giống buildPhotoDraft / rowReady của frontend/src/lib/meals.ts).
 * Chỉ là trạng thái giao diện: không dòng nào được lưu cho tới khi người dùng bấm "Lưu".
 */
import type { FoodSearchItem, PhotoItem } from "@/api/types/meals";
import { parseGrams } from "@/lib/grams";

export interface PhotoDraftRow {
  key: string;
  item: PhotoItem;
  /** Mục sẽ lưu: có sẵn khi status = match; các trạng thái khác phải tự chọn trong options */
  chosen: FoodSearchItem | null;
  gramsText: string;
  include: boolean;
  saved: boolean;
}

export function buildPhotoDraft(items: PhotoItem[]): PhotoDraftRow[] {
  return items.map((item, i) => ({
    key: `${i}-${item.query}`,
    item,
    chosen: item.status === "match" ? item.food : null,
    gramsText: String(item.estimated_grams),
    include: item.status === "match",
    saved: false,
  }));
}

/** Dòng sẽ được lưu khi bấm "Lưu": được tick, đã chọn mục, số gam hợp lệ, chưa lưu trước đó. */
export function rowReady(row: PhotoDraftRow): boolean {
  return row.include && !row.saved && row.chosen !== null && parseGrams(row.gramsText) !== null;
}
