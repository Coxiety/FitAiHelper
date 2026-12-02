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

export function parseGrams(text: string): number | null {
  const g = Number(text.replace(",", ".").trim());
  return text.trim() !== "" && Number.isFinite(g) && g > 0 && g <= MAX_GRAMS ? g : null;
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

// ── Quét nhãn dinh dưỡng (lát H4; API: POST /meals/analyze-label, POST /meals/from-label) ─────────────
export type LabelBasis = "per_100" | "per_serving";
export type LabelUnit = "g" | "ml";
export const LABEL_NUTRIENT_KEYS = ["energy_kcal", "protein_g", "fat_g", "carb_g", "fiber_g"] as const;
export type LabelNutrientKey = (typeof LABEL_NUTRIENT_KEYS)[number];
export type LabelNutrients = Record<LabelNutrientKey, number | null>;

/** Kết quả đọc nhãn (CHƯA ghi). Mọi câu (notes, warnings, disclaimer) do server trả: hiện nguyên văn. */
export interface LabelAnalysis {
  product_name: string | null;
  unit: LabelUnit;
  serving_text: string | null;
  /** Số g/ml của một khẩu phần theo nhãn */
  serving_amount: number | null;
  /** per_100: nutrients trên 100 g/ml; per_serving: NGUYÊN số in theo một khẩu phần serving_amount g/ml (có thể thiếu) */
  basis: LabelBasis;
  nutrients: LabelNutrients;
  energy_from_kj: boolean;
  /** Phải nhập số g/ml của một khẩu phần trước khi lưu */
  needs_serving_amount: boolean;
  /** Trường đọc chưa chắc (tô vàng): khoá nutrients, serving_amount, unit, name (tên lấy từ tiêu đề bảng / trống) */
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

export const labelApi = {
  analyze: (photo: Blob, filename = "nhan.jpg") => {
    const form = new FormData();
    form.append("file", photo, filename);
    return apiClient.postForm<LabelAnalysis>("/meals/analyze-label", form);
  },
  save: (data: LabelMealCreate) => apiClient.post<MealEntry>("/meals/from-label", data),
};

/**
 * Biểu mẫu xác nhận nhãn: mọi ô là chuỗi đang gõ. Thiết kế "Số liệu ghi trên [X] [g | ml]": các số trong `values`
 * là số in trên nhãn cho X g/ml. X = 100 → gửi basis per_100; X khác → basis per_serving, serving_amount = X (server
 * tự quy ra trên 100). Năng lượng luôn là kcal in trên nhãn, không tính lại từ đạm / béo / carb.
 */
export interface LabelDraft {
  name: string;
  unit: LabelUnit;
  /** X: số g/ml mà các số liệu trên nhãn ghi theo */
  basisAmountText: string;
  values: Record<LabelNutrientKey, string>;
  /** Lượng ăn (g/ml); điền sẵn bằng X */
  amountText: string;
  /** Người dùng đã tự sửa lượng ăn: đổi X không còn kéo lượng ăn theo */
  amountEdited: boolean;
}

function numText(value: number | null): string {
  return value === null ? "" : String(value);
}

export function buildLabelDraft(a: LabelAnalysis): LabelDraft {
  const values = {} as Record<LabelNutrientKey, string>;
  for (const k of LABEL_NUTRIENT_KEYS) values[k] = numText(a.nutrients[k]);
  return {
    name: a.product_name ?? "",
    unit: a.unit,
    // per_100 → X = 100; per_serving (nhãn chỉ có cột khẩu phần, số đúng như in) → X = số g/ml của khẩu phần;
    // thiếu số đó (needs_serving_amount) → để trống, bắt nhập
    basisAmountText: a.basis === "per_100" ? "100" : numText(a.serving_amount),
    values,
    // Lượng ăn điền sẵn bằng X (cơ sở của nhãn); X thiếu thì trống
    amountText: a.basis === "per_100" ? "100" : numText(a.serving_amount),
    amountEdited: false,
  };
}

/** Đổi X: lượng ăn điền sẵn (chưa sửa tay) đổi theo X; đã sửa tay thì giữ nguyên. */
export function withBasisAmount(d: LabelDraft, basisAmountText: string): Partial<LabelDraft> {
  return d.amountEdited ? { basisAmountText } : { basisAmountText, amountText: basisAmountText };
}

/** Người dùng tự sửa lượng ăn (ô nhập). */
export function withAmount(amountText: string): Partial<LabelDraft> {
  return { amountText, amountEdited: true };
}

/** Dòng "Nhãn ghi số liệu cho X" chưa chắc: thiếu X, hoặc server báo đơn vị / khẩu phần (khi X là khẩu phần) chưa chắc. */
function basisUncertain(a: LabelAnalysis): boolean {
  return (
    a.needs_serving_amount ||
    a.uncertain_fields.includes("unit") ||
    (a.basis === "per_serving" && a.uncertain_fields.includes("serving_amount"))
  );
}

/** Mở sẵn ô sửa X (không cần bấm "Sửa") khi X thiếu hoặc chưa chắc. */
export function labelBasisStartsOpen(a: LabelAnalysis): boolean {
  return basisUncertain(a);
}

/** Ô số liệu: trống → null (không in trên nhãn); số ≥ 0 (nhận dấu phẩy) → số; còn lại → undefined (sai). */
export function parseNutrientText(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Số liệu trên 100 g/ml để XEM TRƯỚC (server tự quy đổi và tính lại khi lưu). null = chưa đủ dữ liệu. */
export function labelPer100(d: LabelDraft): LabelNutrients | null {
  const basis = parseGrams(d.basisAmountText);
  if (basis === null) return null;
  const out = {} as LabelNutrients;
  for (const k of LABEL_NUTRIENT_KEYS) {
    const v = parseNutrientText(d.values[k]);
    if (v === undefined) return null;
    out[k] = v === null ? null : (v * 100) / basis;
  }
  return out;
}

/** Xem trước số liệu của lượng ăn (làm tròn 0,1 như server). */
export function labelPreview(d: LabelDraft): LabelNutrients | null {
  const per100 = labelPer100(d);
  const amount = parseGrams(d.amountText);
  if (per100 === null || amount === null) return null;
  const out = {} as LabelNutrients;
  for (const k of LABEL_NUTRIENT_KEYS) out[k] = scalePreview(per100[k], amount);
  return out;
}

/** Có ít nhất một chữ cái (chữ có hoa / thường khác nhau; không dùng \p{L} vì engine Hermes của app). */
function hasLetter(text: string): boolean {
  return [...text].some((ch) => ch.toLowerCase() !== ch.toUpperCase());
}

/** Lý do chưa lưu được (để nút Lưu tắt và hiện ngay dưới form); [] = lưu được. Web và app dùng cùng câu. */
export function labelDraftProblems(d: LabelDraft): string[] {
  const out: string[] = [];
  if (!hasLetter(d.name)) out.push("Nhập tên sản phẩm.");
  if (parseGrams(d.basisAmountText) === null) {
    out.push(`Nhập số ${d.unit} mà số liệu trên nhãn ghi theo (lớn hơn 0, tối đa ${MAX_GRAMS}).`);
  }
  const kcal = parseNutrientText(d.values.energy_kcal);
  if (kcal === null || kcal === undefined) out.push("Nhập năng lượng (kcal).");
  if (LABEL_NUTRIENT_KEYS.some((k) => k !== "energy_kcal" && parseNutrientText(d.values[k]) === undefined)) {
    out.push("Số liệu phải là số không âm (để trống nếu nhãn không in).");
  }
  if (parseGrams(d.amountText) === null) out.push(`Nhập lượng ăn (lớn hơn 0, tối đa ${MAX_GRAMS} ${d.unit}).`);
  return out;
}

/** Ô tên tô vàng: server báo "name" chưa chắc VÀ người dùng chưa sửa tên (so với tên server điền sẵn). */
export function labelNameNeedsReview(a: LabelAnalysis, d: LabelDraft): boolean {
  return a.uncertain_fields.includes("name") && d.name === (a.product_name ?? "");
}

/** Ô X tô vàng: thiếu X và chưa nhập số hợp lệ; hoặc server báo chưa chắc và người dùng chưa đổi X / đơn vị. */
export function labelBasisNeedsReview(a: LabelAnalysis, d: LabelDraft): boolean {
  if (a.needs_serving_amount) return parseGrams(d.basisAmountText) === null;
  const initialX = a.basis === "per_100" ? "100" : numText(a.serving_amount);
  return basisUncertain(a) && d.basisAmountText === initialX && d.unit === a.unit;
}

/** Body POST /meals/from-label: X = 100 → per_100; X khác → per_serving với serving_amount = X. */
export function labelSavePayload(d: LabelDraft, mealType: MealType, date: string): LabelMealCreate {
  const nutrients = {} as LabelNutrients;
  for (const k of LABEL_NUTRIENT_KEYS) nutrients[k] = parseNutrientText(d.values[k]) ?? null;
  const basis = parseGrams(d.basisAmountText)!;
  return {
    name: d.name.trim(),
    unit: d.unit,
    serving_text: null,
    serving_amount: basis === 100 ? null : basis,
    basis: basis === 100 ? "per_100" : "per_serving",
    nutrients,
    grams: parseGrams(d.amountText)!,
    meal_type: mealType,
    eaten_on: date,
  };
}
