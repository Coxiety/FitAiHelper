import { apiClient } from "./api-client";
import type { HealthWarning } from "./medical";

export type MealType = "sang" | "trua" | "toi" | "phu";

export const MEAL_TYPES: { value: MealType; label: string }[] = [
  { value: "sang", label: "Bữa sáng" },
  { value: "trua", label: "Bữa trưa" },
  { value: "toi", label: "Bữa tối" },
  { value: "phu", label: "Bữa phụ" },
];

export const MAX_GRAMS = 5000;
/** Thải bỏ từ ngưỡng này trở lên thì nhắc người dùng (cùng ngưỡng với chatbot). */
export const HIGH_REFUSE_PCT = 20;

/** null = không có số liệu (KHÔNG phải 0). */
export interface Nutrients {
  energy_kcal: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
  fiber_g: number | null;
}

export type Preparation = "raw" | "cooked" | "processed" | "dried" | "unknown";

/** Nhãn trạng thái; "unknown" = nguồn không ghi rõ (không đoán). */
export const PREPARATION_LABELS: Record<Preparation, string> = {
  raw: "sống",
  cooked: "đã nấu chín",
  processed: "đã chế biến",
  dried: "khô",
  unknown: "không rõ trạng thái",
};

export interface FoodSourceInfo {
  code: string;
  /** "VN 2007" / "USDA" */
  label: string;
  title: string;
  ref: string;
  /** Ghi chú nguồn số liệu (chỉ mục quản trị viên nhập) */
  note?: string | null;
}

export interface FoodSearchItem {
  id: number;
  code: number | null;
  name_vi: string;
  name_en: string | null;
  /** Mô tả gốc trong nguồn (USDA: tiếng Anh) */
  name_original: string | null;
  group_name: string;
  refuse_pct: number | null;
  source_page: number | null;
  source: FoodSourceInfo;
  /** Giá trị trên 100 g (VN 2007: phần ăn được); carb_g = glucid KHÔNG gồm xơ */
  per_100g: Nutrients;
  /** Carbohydrate gốc của nguồn (USDA: gồm xơ) */
  carb_total_g: number | null;
  /** browse = mục trong danh mục (duyệt theo nhóm), không phải kết quả tìm theo tên */
  match: "exact" | "partial" | "suggestion" | "browse";
  /** Gợi ý gần nhất, KHÔNG phải kết quả đúng tên */
  is_suggestion: boolean;
  preparation: Preparation;
  /** Khớp qua từ đồng nghĩa, vd. "bông cải xanh → súp lơ xanh" (name_vi là tên trong nguồn) */
  matched_via: string | null;
  /** Ghi chú của từ khoá đã duyệt (vd. cơm USDA) */
  note: string | null;
}

/** Lựa chọn khi từ có nhiều nghĩa — không kèm số liệu. */
export interface AmbiguityOption {
  id: number;
  name_vi: string;
  group_name: string;
  preparation: Preparation;
  source_label: string;
}

export interface Ambiguity {
  term: string;
  meanings: { label: string; options: AmbiguityOption[]; search: string | null }[];
}

export interface FoodSearchResult {
  query: string;
  status: "ok" | "ambiguous" | "raw_only";
  items: FoodSearchItem[];
  ambiguity: Ambiguity | null;
  /** Món đã nấu (vd. cơm) mà bảng chỉ có nguyên liệu sống (gạo) */
  raw_only: { dish: string; raw_label: string; note: string } | null;
}

export interface MealEntry extends Nutrients {
  id: string;
  food_id: number;
  food_name: string;
  refuse_pct: number | null;
  eaten_on: string;
  meal_type: MealType;
  grams: number;
  created_at: string;
}

export interface DayMeals {
  date: string;
  meals: Record<MealType, MealEntry[]>;
}

export interface MacroValues {
  energy_kcal: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
}

export interface DailySummary {
  date: string;
  entries_count: number;
  eaten: MacroValues & { fiber_g: number };
  incomplete_totals: boolean;
  incomplete_entries: number;
  missing_by_nutrient: Partial<Record<keyof Nutrients, number>>;
  is_complete: boolean;
  missing_fields: string[];
  /** null cả khối khi hồ sơ chưa đủ; bệnh lý không đổi mục tiêu */
  target: MacroValues | null;
  remaining: MacroValues | null;
  /** Carb đã ăn lấy từ cột glucid của nguồn, không gồm xơ */
  carb_note: string;
  health_warnings: HealthWarning[];
}

/** Hôm nay theo giờ Việt Nam: giờ UTC hiện tại + 7 tiếng (không dùng múi giờ của máy). */
export function todayVN(now: number = Date.now()): string {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Xem trước giá trị theo số gam (chỉ để hiển thị; số lưu do server tính). null giữ null. */
export function scalePreview(value: number | null, grams: number): number | null {
  if (value === null) return null;
  return Math.round(((value * grams) / 100) * 10) / 10;
}

export function formatValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return "không có số liệu";
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;
}

export interface FoodGroup {
  name: string;
  count: number;
}

/** Một trang danh mục (GET /foods/browse). Tìm theo tên dùng foodsApi.search. */
export interface FoodBrowsePage {
  group: string | null;
  page: number;
  page_size: number;
  total: number;
  has_more: boolean;
  items: FoodSearchItem[];
  groups: FoodGroup[];
}

/** Số mục mỗi trang khi duyệt (server cho tối đa 50). */
export const BROWSE_PAGE_SIZE = 20;

/** Nối trang mới vào danh sách đang có, bỏ mục trùng id (giữ thứ tự). */
export function appendBrowseItems(current: FoodSearchItem[], next: FoodSearchItem[]): FoodSearchItem[] {
  const seen = new Set(current.map((i) => i.id));
  return [...current, ...next.filter((i) => !seen.has(i.id))];
}

export const foodsApi = {
  search: (q: string, signal?: AbortSignal) =>
    apiClient.get<FoodSearchResult>(
      `/foods?q=${encodeURIComponent(q)}`,
      { signal }
    ),
  browse: (params: { group?: string | null; page?: number; pageSize?: number }, signal?: AbortSignal) => {
    const qs = new URLSearchParams({
      page: String(params.page ?? 1),
      page_size: String(params.pageSize ?? BROWSE_PAGE_SIZE),
    });
    if (params.group) qs.set("group", params.group);
    return apiClient.get<FoodBrowsePage>(`/foods/browse?${qs.toString()}`, { signal });
  },
};

export const mealsApi = {
  list: (date: string) => apiClient.get<DayMeals>(`/meals?date=${date}`),
  summary: (date: string) => apiClient.get<DailySummary>(`/meals/summary?date=${date}`),
  create: (data: { food_id: number; grams: number; meal_type: MealType; eaten_on: string }) =>
    apiClient.post<MealEntry>("/meals", data),
  update: (id: string, data: { grams?: number; meal_type?: MealType }) =>
    apiClient.patch<MealEntry>(`/meals/${id}`, data),
  remove: (id: string) => apiClient.delete<void>(`/meals/${id}`),
};

// ── Quét ảnh bữa ăn (lát G4; API ở backend/api/routers/meals.py) ──────────────
/** Trạng thái quét ảnh: đã đồng ý gửi ảnh chưa, lượt còn lại, câu thông báo (hiện nguyên văn). */
export interface PhotoScanStatus {
  consented: boolean;
  consented_at: string | null;
  provider: string;
  notice: string;
  /** 0 = chức năng đang tắt */
  daily_limit: number;
  used_today: number;
  remaining_today: number;
  max_bytes: number;
  accepted_types: string[];
}

export type PhotoItemStatus = "match" | "choose" | "raw_only" | "not_found";

/** Một món mô hình thấy trong ảnh, đã ghép với bảng thực phẩm. CHƯA ghi vào nhật ký. */
export interface PhotoItem {
  display_name: string;
  query: string;
  /** Ước lượng từ ảnh 2D: người dùng phải xem và sửa */
  estimated_grams: number;
  status: PhotoItemStatus;
  food: FoodSearchItem | null;
  options: FoodSearchItem[];
  note: string | null;
}

export interface PhotoAnalysis {
  photo_type: "dish";
  items: PhotoItem[];
  disclaimer: string;
  remaining_today: number;
}

/** Cạnh dài tối đa khi thu nhỏ ở trình duyệt (server cũng thu nhỏ về 1280 px). */
export const PHOTO_MAX_SIDE = 1280;

/** Kích thước sau khi thu nhỏ, giữ tỉ lệ, không phóng to ảnh nhỏ. */
export function photoTargetSize(width: number, height: number, maxSide = PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Một dòng trong danh sách xem lại sau khi quét (trạng thái giao diện, chưa lưu). */
export interface PhotoDraftRow {
  key: string;
  item: PhotoItem;
  /** Mục người dùng sẽ lưu: có sẵn khi status = match; các trạng thái khác phải tự chọn trong options */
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

export function parseGrams(text: string): number | null {
  const g = Number(text.replace(",", ".").trim());
  return text.trim() !== "" && Number.isFinite(g) && g > 0 && g <= MAX_GRAMS ? g : null;
}

/** Dòng sẽ được lưu khi bấm "Lưu": được tick, đã chọn mục, số gam hợp lệ, chưa lưu trước đó. */
export function rowReady(row: PhotoDraftRow): boolean {
  return row.include && !row.saved && row.chosen !== null && parseGrams(row.gramsText) !== null;
}

export const photoApi = {
  status: () => apiClient.get<PhotoScanStatus>("/meals/photo-consent"),
  consent: () => apiClient.put<PhotoScanStatus>("/meals/photo-consent", { consent: true }),
  revoke: () => apiClient.delete<PhotoScanStatus>("/meals/photo-consent"),
  analyze: (photo: Blob, filename = "bua-an.jpg") => {
    const form = new FormData();
    form.append("file", photo, filename);
    return apiClient.postForm<PhotoAnalysis>("/meals/analyze-photo", form);
  },
};
