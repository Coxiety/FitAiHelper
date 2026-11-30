"use client";

/**
 * Quét nhãn dinh dưỡng bao bì (lát H4): POST /meals/analyze-label → biểu mẫu xác nhận → POST /meals/from-label.
 * - Đồng ý gửi ảnh và lượt quét dùng chung với "Quét ảnh" (ScanAccess; 10 lượt/ngày cho cả hai).
 * - Biểu mẫu: tên (bắt buộc), dòng "Số liệu ghi trên [X] [g | ml]" (X = 100 khi nhãn có cột trên 100; thiếu thì
 *   trống, tô vàng, bắt nhập), năng lượng (kcal in trên nhãn, bắt buộc, không tính lại) + đạm, béo, carb; chất xơ trong
 *   mục thu gọn "Chất khác (nếu có)"; lượng ăn (×½ ×1 ×2 theo X, nút ±, ô nhập), bữa. Ô server báo chưa chắc tô vàng.
 * - Xem trước kcal/macro chỉ để xem: server quy đổi và TỰ TÍNH lại khi lưu. Không có đường tự lưu.
 * - Mọi câu ghi chú, cảnh báo, lỗi lấy NGUYÊN VĂN từ server (web và app không lệch chữ).
 * - Ảnh không được hiện lại hay lưu ở trình duyệt.
 * Ý tưởng biểu mẫu sửa được + nút nhân khẩu phần tham khảo Coxiety/FitAiHelper@4e8dafb (Hai Dong Nguyen); viết mới.
 */
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { PhotoPicker, ScanGate, scanErrorText, type ScanStatusState } from "@/components/meals/ScanAccess";
import { cn } from "@/lib/utils";
import {
  GRAM_STEPS,
  MEAL_TYPES,
  buildLabelDraft,
  formatValue,
  labelApi,
  labelBasisNeedsReview,
  labelDraftProblems,
  labelNameNeedsReview,
  labelPreview,
  labelSavePayload,
  servingMultiple,
  stepGrams,
  type LabelAnalysis,
  type LabelDraft,
  type LabelNutrientKey,
  type MealType,
} from "@/lib/meals";

const NUTRIENT_LABELS: Record<LabelNutrientKey, { label: string; unit: string }> = {
  energy_kcal: { label: "Năng lượng", unit: "kcal" },
  protein_g: { label: "Chất đạm", unit: "g" },
  fat_g: { label: "Chất béo", unit: "g" },
  carb_g: { label: "Carb", unit: "g" },
  fiber_g: { label: "Chất xơ", unit: "g" },
};
const MAIN_KEYS: LabelNutrientKey[] = ["energy_kcal", "protein_g", "fat_g", "carb_g"];
const OTHER_KEYS: LabelNutrientKey[] = ["fiber_g"];
const MULTIPLES = [
  [0.5, "×½"],
  [1, "×1"],
  [2, "×2"],
] as const;

const inputClass =
  "w-full rounded-lg border px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600";

function fieldClass(uncertain: boolean): string {
  return cn(inputClass, uncertain ? "border-amber-400 bg-amber-50" : "border-gray-300");
}

interface LabelScanProps {
  scan: ScanStatusState;
  date: string;
  initialMealType: MealType;
  onSaved: () => void;
  onCancel: () => void;
  onUnauthorized: () => void;
}

export function LabelScan({ scan: access, date, initialMealType, onSaved, onCancel, onUnauthorized }: LabelScanProps) {
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<LabelAnalysis | null>(null);
  const [draft, setDraft] = useState<LabelDraft | null>(null);
  const [mealType, setMealType] = useState<MealType>(initialMealType);

  const clearResult = () => {
    setResult(null);
    setDraft(null);
  };

  const fail = (err: any, fallback: string) => {
    if (err?.status === 401) return onUnauthorized();
    setError(scanErrorText(err, fallback));
  };

  const analyze = async (photo: Blob) => {
    setError("");
    clearResult();
    setScanning(true);
    try {
      const data = await labelApi.analyze(photo);
      setResult(data);
      setDraft(buildLabelDraft(data));
      access.setRemaining(data.remaining_today);
    } catch (err: any) {
      fail(err, "Không đọc được nhãn lúc này. Vui lòng thử lại.");
      // 422 (không đọc được / không phải nhãn) vẫn tính lượt: tải lại số lượt
      if ([403, 422, 429].includes(err?.status)) access.loadStatus();
    } finally {
      setScanning(false);
    }
  };

  const save = async () => {
    if (!draft || saving || labelDraftProblems(draft).length > 0) return;
    setSaving(true);
    setError("");
    try {
      await labelApi.save(labelSavePayload(draft, mealType, date));
      clearResult();
      onSaved();
    } catch (err: any) {
      fail(err, "Không lưu được món này. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScanGate scan={access} working={scanning || saving} onRevoked={clearResult}>
      {(status) => (
        <div className="space-y-3">
          {!draft && (
            <PhotoPicker
              status={status}
              scanning={scanning}
              disabled={saving}
              title="Chọn hoặc chụp bảng thông tin dinh dưỡng trên bao bì"
              busyTitle="Đang đọc nhãn…"
              onPhoto={analyze}
              onError={setError}
            />
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          {result && draft && (
            <LabelForm
              result={result}
              draft={draft}
              onChange={(patch) => setDraft((d) => (d ? { ...d, ...patch } : d))}
              mealType={mealType}
              onMealType={setMealType}
              saving={saving}
              onSave={save}
              onRescan={() => {
                setError("");
                clearResult();
              }}
              onCancel={onCancel}
            />
          )}
        </div>
      )}
    </ScanGate>
  );
}

function LabelForm({
  result,
  draft,
  onChange,
  mealType,
  onMealType,
  saving,
  onSave,
  onRescan,
  onCancel,
}: {
  result: LabelAnalysis;
  draft: LabelDraft;
  onChange: (patch: Partial<LabelDraft>) => void;
  mealType: MealType;
  onMealType: (m: MealType) => void;
  saving: boolean;
  onSave: () => void;
  onRescan: () => void;
  onCancel: () => void;
}) {
  const uncertain = new Set(result.uncertain_fields);
  const problems = labelDraftProblems(draft);
  const preview = labelPreview(draft);
  const unit = draft.unit;
  const hasServing = servingMultiple(draft, 1) !== null;

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{result.disclaimer}</p>
      {result.warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-inset ring-red-200">
          {result.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {result.notes.length > 0 && (
        <ul className="space-y-1 text-xs text-gray-600">
          {result.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <label className="block text-sm text-gray-700">
        Tên sản phẩm <span className="text-red-600">*</span>
        <input
          value={draft.name}
          maxLength={200}
          onChange={(e) => onChange({ name: e.target.value })}
          className={cn("mt-1", fieldClass(labelNameNeedsReview(result, draft)))}
          placeholder="vd. Sữa tươi ít đường"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
        <span>Số liệu ghi trên</span>
        <input
          inputMode="decimal"
          aria-label="Số g hoặc ml mà số liệu trên nhãn ghi theo"
          value={draft.basisAmountText}
          onChange={(e) => onChange({ basisAmountText: e.target.value })}
          className={cn("w-24", fieldClass(labelBasisNeedsReview(result, draft)))}
        />
        <div
          role="radiogroup"
          aria-label="Đơn vị"
          className={cn("flex gap-1 rounded-lg p-1", uncertain.has("unit") ? "bg-amber-100" : "bg-gray-100")}
        >
          {(["g", "ml"] as const).map((u) => (
            <button
              key={u}
              type="button"
              role="radio"
              aria-checked={unit === u}
              onClick={() => onChange({ unit: u })}
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                unit === u ? "bg-white font-medium text-gray-900 shadow-sm" : "text-gray-600"
              )}
            >
              {u}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {MAIN_KEYS.map((k) => (
          <NutrientInput key={k} k={k} draft={draft} uncertain={uncertain.has(k)} onChange={onChange} />
        ))}
      </div>
      <details className="rounded-lg border border-gray-200 px-3 py-2" open={OTHER_KEYS.some((k) => draft.values[k] !== "")}>
        <summary className="cursor-pointer text-sm text-gray-700">Chất khác (nếu có)</summary>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {OTHER_KEYS.map((k) => (
            <NutrientInput key={k} k={k} draft={draft} uncertain={uncertain.has(k)} onChange={onChange} />
          ))}
        </div>
      </details>

      <div className="space-y-1.5">
        <label className="block text-sm text-gray-700">
          Lượng ăn ({unit}) <span className="text-red-600">*</span>
          <input
            inputMode="decimal"
            value={draft.amountText}
            onChange={(e) => onChange({ amountText: e.target.value })}
            className={cn("mt-1 max-w-40", fieldClass(false))}
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {MULTIPLES.map(([factor, text]) => (
            <Button
              key={text}
              size="sm"
              variant="secondary"
              disabled={!hasServing}
              title={hasServing ? undefined : "Nhập số g/ml mà số liệu trên nhãn ghi theo trước"}
              onClick={() => onChange({ amountText: servingMultiple(draft, factor)! })}
            >
              {text} ({servingMultiple(draft, factor) ?? "?"} {unit})
            </Button>
          ))}
          {GRAM_STEPS.map((step) => (
            <Button key={step} size="sm" variant="ghost" onClick={() => onChange({ amountText: stepGrams(draft.amountText, step) })}>
              {step > 0 ? `+${step}` : step}
            </Button>
          ))}
        </div>
      </div>

      <label className="block text-sm text-gray-700">
        Bữa
        <select
          value={mealType}
          onChange={(e) => onMealType(e.target.value as MealType)}
          className="mt-1 block rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
        >
          {MEAL_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>

      <div className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-950 ring-1 ring-inset ring-brand-200">
        {preview ? (
          <p>
            Xem trước ({draft.amountText} {unit}): <strong>{formatValue(preview.energy_kcal, "kcal")}</strong> · đạm{" "}
            {formatValue(preview.protein_g, "g")} · béo {formatValue(preview.fat_g, "g")} · carb{" "}
            {formatValue(preview.carb_g, "g")} · xơ {formatValue(preview.fiber_g, "g")}
          </p>
        ) : (
          <p className="text-gray-600">Điền đủ số liệu và lượng ăn để xem trước.</p>
        )}
        <p className="mt-0.5 text-xs text-brand-800">Chỉ để xem; hệ thống tự tính lại khi lưu.</p>
      </div>

      {problems.length > 0 && (
        <ul className="space-y-0.5 text-xs text-red-600">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Huỷ
        </Button>
        <Button variant="secondary" onClick={onRescan} disabled={saving}>
          Quét lại
        </Button>
        <Button onClick={onSave} loading={saving} disabled={problems.length > 0}>
          Lưu
        </Button>
      </div>
    </div>
  );
}

function NutrientInput({
  k,
  draft,
  uncertain,
  onChange,
}: {
  k: LabelNutrientKey;
  draft: LabelDraft;
  uncertain: boolean;
  onChange: (patch: Partial<LabelDraft>) => void;
}) {
  return (
    <label className="text-xs text-gray-700">
      {NUTRIENT_LABELS[k].label} ({NUTRIENT_LABELS[k].unit})
      {k === "energy_kcal" && <span className="text-red-600"> *</span>}
      <input
        inputMode="decimal"
        value={draft.values[k]}
        onChange={(e) => onChange({ values: { ...draft.values, [k]: e.target.value } })}
        className={cn("mt-1", fieldClass(uncertain))}
        placeholder={k === "energy_kcal" ? "kcal in trên nhãn" : "không in trên nhãn"}
      />
    </label>
  );
}
