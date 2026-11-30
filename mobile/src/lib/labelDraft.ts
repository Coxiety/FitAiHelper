/**
 * Biểu mẫu xác nhận nhãn dinh dưỡng (lát H5) — CÙNG logic và câu chữ với phần quét nhãn của frontend/src/lib/meals.ts.
 * Thiết kế "Số liệu ghi trên [X] [g | ml]": các số trong `values` là số in trên nhãn cho X g/ml. X = 100 → gửi basis
 * per_100; X khác → basis per_serving, serving_amount = X (server tự quy ra trên 100). Năng lượng luôn là kcal in
 * trên nhãn, không tính lại từ đạm / béo / carb. Chỉ là trạng thái giao diện: không lưu cho tới khi bấm "Lưu".
 */
import {
  LABEL_NUTRIENT_KEYS,
  MAX_GRAMS,
  scalePreview,
  type LabelAnalysis,
  type LabelMealCreate,
  type LabelNutrientKey,
  type LabelNutrients,
  type LabelUnit,
  type MealType,
} from "@/api/types/meals";
import { parseGrams } from "@/lib/grams";

export interface LabelDraft {
  name: string;
  unit: LabelUnit;
  /** X: số g/ml mà các số liệu trên nhãn ghi theo */
  basisAmountText: string;
  values: Record<LabelNutrientKey, string>;
  /** Lượng ăn (g/ml) */
  amountText: string;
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
    // Mặc định ăn đúng một khẩu phần nếu nhãn ghi; không thì để trống cho người dùng nhập
    amountText: numText(a.serving_amount),
  };
}

/** Ô số liệu: trống → null (không in trên nhãn); số ≥ 0 (nhận dấu phẩy) → số; còn lại → undefined (sai). */
export function parseNutrientText(text: string): number | null | undefined {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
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

/** Lượng ăn = X × hệ số (×½, ×1, ×2); null khi X chưa hợp lệ. */
export function servingMultiple(d: LabelDraft, factor: number): string | null {
  const basis = parseGrams(d.basisAmountText);
  if (basis === null) return null;
  return String(Math.min(MAX_GRAMS, Math.round(basis * factor * 10) / 10));
}

/** Có ít nhất một chữ cái (chữ có hoa / thường khác nhau; không dùng \p{L} vì engine Hermes của app). */
function hasLetter(text: string): boolean {
  return [...text].some((ch) => ch.toLowerCase() !== ch.toUpperCase());
}

/** Lý do chưa lưu được (nút Lưu tắt, hiện dưới form); [] = lưu được. Câu giống hệt web. */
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

/** Ô X tô vàng: thiếu số g/ml của khẩu phần (needs_serving_amount) và người dùng chưa nhập số hợp lệ. */
export function labelBasisNeedsReview(a: LabelAnalysis, d: LabelDraft): boolean {
  return a.needs_serving_amount && parseGrams(d.basisAmountText) === null;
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
