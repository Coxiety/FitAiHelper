/**
 * Đồng bộ tay từ frontend/src/lib/progress.ts — Progress, WeeklyReport và các kiểu con, BodyMetric và giới hạn
 * số đo, PROGRESS_DAYS, shortDate, formatNumber, ProfileMetrics và HealthMetricReference (GET /profile/metrics).
 * fullDate nằm ở src/lib/dates.ts; hàm gọi API ở src/api/progress.ts (chỉ số cơ thể: src/api/overview.ts).
 */
import type { MacroValues } from "./meals";
import type { HealthWarning } from "./medical";

export const PROGRESS_DAYS = [7, 30, 90] as const;
export type ProgressDays = (typeof PROGRESS_DAYS)[number];

export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 300;
export const MIN_WAIST_CM = 30;
export const MAX_WAIST_CM = 250;

export interface BodyMetric {
  id: string;
  measured_on: string;
  weight_kg: number;
  waist_cm: number | null;
  created_at: string;
}

/** GET /body-metrics: mặc định 90 ngày tới hôm nay (giờ VN), xếp theo ngày tăng dần. */
export interface BodyMetricList {
  start_date: string;
  end_date: string;
  items: BodyMetric[];
}

/** Trường không gửi giữ giá trị cũ; waist_cm: null thì xoá vòng eo. */
export interface BodyMetricUpsert {
  measured_on: string;
  weight_kg?: number;
  waist_cm?: number | null;
}

/** "2026-11-04" → "04/11" */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export function formatNumber(value: number, digits = 1): string {
  return value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
}

/** null = không có số liệu (KHÔNG phải 0). */
export interface NullableMacros {
  energy_kcal: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
}

export interface ProgressDay extends NullableMacros {
  date: string;
  has_log: boolean;
  entries_count: number;
  incomplete_totals: boolean;
  incomplete_entries: number;
  weight_kg: number | null;
}

export interface ComparisonItem {
  average: number;
  target: number;
  /** Trung bình − mục tiêu (âm = thấp hơn) */
  diff: number;
  diff_pct: number;
}

export type Comparison = Record<keyof MacroValues, ComparisonItem | null>;

export interface WeightChange {
  first_date: string;
  first_kg: number;
  last_date: string;
  last_kg: number;
  change_kg: number;
  measurements_count: number;
}

export interface ProgressStats {
  days_count: number;
  logged_days: number;
  incomplete_days: number;
  average: NullableMacros;
  comparison: Comparison | null;
  weight_measurements: number;
  weight_change: WeightChange | null;
  calorie_note: string;
}

export interface Progress {
  days: number;
  period_label: string;
  start_date: string;
  end_date: string;
  is_complete: boolean;
  missing_fields: string[];
  target: MacroValues | null;
  series: ProgressDay[];
  stats: ProgressStats;
  health_warnings: HealthWarning[];
  latest_weight: { measured_on: string; weight_kg: number; waist_cm: number | null } | null;
}

export interface WeeklyReport {
  week_start: string;
  week_end: string;
  is_partial_week: boolean;
  days_elapsed: number;
  /** Mẫu số: 7, hoặc số ngày đã qua nếu tuần chưa hết */
  days_counted: number;
  logged_days: number;
  is_complete: boolean;
  missing_fields: string[];
  target: MacroValues | null;
  average: NullableMacros;
  comparison: Comparison | null;
  weight_change: WeightChange | null;
  weight_measurements: number;
  missing_days: string[];
  incomplete_days: string[];
  calorie_note: string;
  /** Nhận xét trung tính do server tạo */
  notes: string[];
  health_warnings: HealthWarning[];
}

/** Căn cứ tài liệu của một chỉ số (GET /profile/metrics → references). Chép từ Coxiety/FitAiHelper@f097112. */
export interface HealthMetricReference {
  key: string;
  metric: string;
  formula: string;
  source_title: string;
  authors_org: string;
  year: number;
  identifier: string;
  url: string;
  notes: string;
}

/** GET /profile/metrics. Hồ sơ chưa đủ → is_complete=false, các chỉ số null; references luôn có. */
export interface ProfileMetrics {
  is_complete: boolean;
  missing_fields: string[];
  bmi: number | null;
  bmi_category: string | null;
  /** Nhãn tham khảo châu Á – Thái Bình Dương (23–24,9 = "Có nguy cơ"), không phải chẩn đoán */
  bmi_asia_category: string | null;
  bmr: number | null;
  tdee: number | null;
  target_calories: number | null;
  calorie_floor_applied: boolean | null;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
  health_warnings: HealthWarning[];
  references: HealthMetricReference[];
  /** Thang BMI (asia, global) để vẽ; ngưỡng lấy từ backend (metrics_service.BMI_SCALES), giao diện không tự đặt */
  bmi_scales: BmiScale[];
}

// ── Thang phân loại BMI và phân bổ macro (chỉ hiển thị số API đã trả, không tự tính chỉ số) ──
// Cùng nội dung với frontend/src/lib/progress.ts (sửa một bên thì sửa cả bên kia).
export type BmiLevel = "under" | "normal" | "risk" | "high";
export type BmiScaleKey = "asia" | "global";

/** Một mức: min ≤ BMI < max (BMI làm tròn 0,1); null = không chặn. */
export interface BmiBand {
  level: BmiLevel;
  label: string;
  min: number | null;
  max: number | null;
}

export interface BmiScale {
  key: BmiScaleKey;
  name: string;
  bands: BmiBand[];
}

/** Khoảng BMI để VẼ thang (hai mức đầu cuối không có chặn). Không phải ngưỡng phân loại. */
export const BMI_DRAW_MIN = 14;
export const BMI_DRAW_MAX = 35;

function bandHas(b: BmiBand, bmi: number): boolean {
  return (b.min === null || bmi >= b.min) && (b.max === null || bmi < b.max);
}

/**
 * Mức đang có trên thang: lấy mức có đúng nhãn API trả (nhãn là kết quả phân loại của backend); chỉ khi không có
 * mức trùng nhãn mới xét theo ngưỡng. Backend có test bảo đảm hai cách luôn ra cùng một mức.
 */
export function activeBmiBand(scale: BmiScale, bmi: number | null, label: string | null): BmiBand | null {
  const byLabel = label ? scale.bands.find((b) => b.label === label) : undefined;
  if (byLabel) return byLabel;
  return bmi === null ? null : (scale.bands.find((b) => bandHas(b, bmi)) ?? null);
}

/** Chữ khoảng của một mức: "< 18,5", "18,5 – 22,9", "≥ 25,0" (max loại trừ nên ghi max − 0,1). */
export function bmiBandRange(b: BmiBand): string {
  const f = (v: number) => v.toFixed(1).replace(".", ","); // luôn 1 chữ số thập phân, không phụ thuộc Intl của Hermes
  if (b.min === null && b.max !== null) return `< ${f(b.max)}`;
  if (b.max === null && b.min !== null) return `≥ ${f(b.min)}`;
  if (b.min !== null && b.max !== null) return `${f(b.min)} – ${f(Math.round((b.max - 0.1) * 10) / 10)}`;
  return "";
}

const clampDraw = (v: number) => Math.min(BMI_DRAW_MAX, Math.max(BMI_DRAW_MIN, v));

/** Bề rộng (%) mỗi mức trên thang vẽ 14–35; tổng 100. */
export function bmiBandWidths(scale: BmiScale): number[] {
  const span = BMI_DRAW_MAX - BMI_DRAW_MIN;
  return scale.bands.map((b) => {
    const lo = clampDraw(b.min ?? BMI_DRAW_MIN);
    const hi = clampDraw(b.max ?? BMI_DRAW_MAX);
    return Math.max(0, ((hi - lo) / span) * 100);
  });
}

/** Vị trí (%) của chấm BMI trên thang vẽ; BMI ngoài 14–35 nằm ở mép. */
export function bmiMarkerPct(bmi: number): number {
  return ((clampDraw(bmi) - BMI_DRAW_MIN) / (BMI_DRAW_MAX - BMI_DRAW_MIN)) * 100;
}

/** Hệ số Atwater (kcal/g), cùng hằng số backend dùng khi tính carb. */
export const ATWATER = { protein: 4, fat: 9, carb: 4 } as const;

export interface MacroPart {
  grams: number;
  kcal: number;
  /** % trên tổng kcal của 3 chất (làm tròn; carb = 100 − protein − béo để tổng đúng 100) */
  pct: number;
}

export interface MacroSplit {
  protein: MacroPart;
  fat: MacroPart;
  carb: MacroPart;
  /** protein×4 + béo×9 + carb×4; có thể lệch calo mục tiêu vài kcal do backend làm tròn gam */
  totalKcal: number;
}

/** Phân bổ macro từ số gam API trả; thiếu một chất (null) hoặc tổng 0 → null ("chưa đủ dữ liệu"). */
export function macroSplit(proteinG: number | null, fatG: number | null, carbG: number | null): MacroSplit | null {
  if (proteinG === null || fatG === null || carbG === null) return null;
  const pK = proteinG * ATWATER.protein;
  const fK = fatG * ATWATER.fat;
  const cK = carbG * ATWATER.carb;
  const total = pK + fK + cK;
  if (!(total > 0)) return null;
  const pPct = Math.round((pK / total) * 100);
  const fPct = Math.round((fK / total) * 100);
  return {
    protein: { grams: proteinG, kcal: pK, pct: pPct },
    fat: { grams: fatG, kcal: fK, pct: fPct },
    carb: { grams: carbG, kcal: cK, pct: Math.max(0, 100 - pPct - fPct) },
    totalKcal: total,
  };
}

