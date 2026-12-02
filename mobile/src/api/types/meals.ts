/**
 * Đồng bộ tay từ frontend/src/lib/meals.ts — chỉ kiểu dữ liệu, hằng số và hàm thuần
 * (bỏ foodsApi/mealsApi; hàm gọi API của mobile ở src/api/meals.ts).
 */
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

export interface FoodGroup {
  name: string;
  count: number;
}

/** Một trang danh mục (GET /foods/browse); giống FoodBrowsePage của frontend/src/lib/meals.ts. */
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

export interface FoodSearchResult {
  query: string;
  status: "ok" | "ambiguous" | "raw_only";
  items: FoodSearchItem[];
  ambiguity: Ambiguity | null;
  /** Món đã nấu (vd. cơm) mà bảng chỉ có nguyên liệu sống (gạo) */
  raw_only: { dish: string; raw_label: string; note: string } | null;
}

export interface FoodBrowseResult {
  total: number;
  page: number;
  page_size: number;
  groups: string[];
  items: FoodSearchItem[];
}

export interface MealEntry extends Nutrients {
  id: string;
  /** null = món ghi từ nhãn dinh dưỡng bao bì (không thuộc bảng thực phẩm) */
  food_id: number | null;
  food_name: string;
  refuse_pct: number | null;
  eaten_on: string;
  meal_type: MealType;
  /** Lượng ăn theo `unit` (món từ nhãn có thể là ml) */
  grams: number;
  created_at: string;
  source: "catalog" | "label";
  unit: "g" | "ml";
  /** Khẩu phần in trên nhãn (chỉ món từ nhãn) */
  serving_text: string | null;
  /** Chỉ món từ nhãn: câu của server, hiện nguyên văn */
  carb_note: string | null;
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

// ── Quét ảnh bữa ăn (giống frontend/src/lib/meals.ts; API ở backend/api/routers/meals.py) ──────────────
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

/** Một thành phần mô hình thấy trong ảnh, đã ghép với bảng thực phẩm. CHƯA ghi vào nhật ký. */
export interface PhotoItem {
  /** Tên chung mô hình đọc (vd. "sườn") */
  name: string;
  /** Cách nấu mô hình NHÌN THẤY; "không rõ" / null = không chắc */
  cooking: string | null;
  /** Phần ăn nhìn thấy (vd. "1 miếng") hoặc khẩu phần mặc định */
  display_name: string;
  /** Tên dùng để tra bảng (vd. "sườn nướng") */
  query: string;
  /** Ước lượng: người dùng phải xem và sửa */
  estimated_grams: number;
  /** model = mô hình ước từ ảnh 2D; default = khẩu phần mặc định của FitAI (ước lượng của nhóm) */
  grams_source: "model" | "default";
  status: PhotoItemStatus;
  /** exact = đúng tên / từ khoá đã duyệt; ranked = đứng đầu theo thứ tự ưu tiên */
  pick_reason: "exact" | "ranked" | null;
  /** Mục đã chọn chỉ gần đúng (xem approx_label) */
  approximate: boolean;
  /** Nhãn gần đúng do backend đặt: "gần đúng: loài khác" (USDA khác loài), "gần đúng: chưa ngâm" (đồ chua) */
  approx_label: string | null;
  /** Đồ ăn kèm được TÍNH vào tổng (đồ chua / mỡ hành / hành lá); khẩu phần mặc định là ước lượng của nhóm */
  side: boolean;
  /** Mục đã chọn sẵn (chỉ khi status = match) */
  food: FoodSearchItem | null;
  /** Mục khác cho nút "Đổi"; is_suggestion = thực phẩm KHÁC (gần giống), không hiện mặc định */
  options: FoodSearchItem[];
  note: string | null;
}

/** Món gộp quản trị viên đã nhập khớp tên món: ghi cả món thay cho các thành phần. */
export interface PhotoDishOption {
  food: FoodSearchItem;
  serving_label: string | null;
  serving_grams: number | null;
}

export interface PhotoAnalysis {
  photo_type: "dish";
  dish_name: string | null;
  items: PhotoItem[];
  dish_options: PhotoDishOption[];
  /** Đồ ăn kèm nhìn thấy CHƯA tính kcal (nước chấm, gia vị...); đồ chua / mỡ hành / hành lá là dòng riêng (side) */
  extras: string[];
  extras_note: string;
  portion_note: string;
  disclaimer: string;
  remaining_today: number;
}

// ── Quét nhãn dinh dưỡng (lát H5; giống frontend/src/lib/meals.ts) ───────────
export type LabelBasis = "per_100" | "per_serving";
export type LabelUnit = "g" | "ml";
export const LABEL_NUTRIENT_KEYS = ["energy_kcal", "protein_g", "fat_g", "carb_g", "fiber_g"] as const;
export type LabelNutrientKey = (typeof LABEL_NUTRIENT_KEYS)[number];
export type LabelNutrients = Record<LabelNutrientKey, number | null>;

/** Kết quả đọc nhãn (CHƯA ghi). Mọi câu (notes, warnings, disclaimer) do server trả: hiện nguyên văn. */
export interface LabelAnalysis {
  /** Tên sản phẩm thật; không thấy thì tiêu đề bảng (khi đó "name" trong uncertain_fields); null = không có */
  product_name: string | null;
  unit: LabelUnit;
  serving_text: string | null;
  /** Số g/ml của một khẩu phần theo nhãn */
  serving_amount: number | null;
  /** per_100: nutrients trên 100 g/ml; per_serving: NGUYÊN số in theo một khẩu phần serving_amount g/ml (có thể thiếu) */
  basis: LabelBasis;
  nutrients: LabelNutrients;
  energy_from_kj: boolean;
  needs_serving_amount: boolean;
  /** Trường đọc chưa chắc (tô vàng): khoá nutrients, serving_amount, unit, name */
  uncertain_fields: string[];
  warnings: string[];
  notes: string[];
  disclaimer: string;
  remaining_today: number;
}

/** Body của POST /meals/from-label: số in trên nhãn; server quy đổi và TỰ TÍNH số liệu phần ăn. */
export interface LabelMealCreate {
  name: string;
  unit: LabelUnit;
  serving_text: string | null;
  serving_amount: number | null;
  basis: LabelBasis;
  nutrients: LabelNutrients;
  grams: number;
  meal_type: MealType;
  eaten_on: string;
}
