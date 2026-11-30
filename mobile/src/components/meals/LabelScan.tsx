/**
 * Quét nhãn dinh dưỡng bao bì (lát H5) — giống frontend/src/components/meals/LabelScan.tsx:
 * POST /meals/analyze-label → biểu mẫu xác nhận → POST /meals/from-label.
 * - Đồng ý gửi ảnh và lượt dùng chung với "Quét ảnh" (ScanAccess; 10 lượt/ngày cho cả hai).
 * - Biểu mẫu: tên (bắt buộc; tô vàng khi server báo "name" và chưa sửa), dòng "Số liệu ghi trên [X] [g | ml]" (X = 100
 *   khi nhãn có cột trên 100; thiếu thì trống, tô vàng, bắt nhập), năng lượng (kcal in trên nhãn, bắt buộc, không tính
 *   lại) + đạm, béo, carb; chất xơ trong mục thu gọn "Chất khác (nếu có)"; lượng ăn (×½ ×1 ×2 theo X, nút ±, ô nhập);
 *   bữa. Ô server báo chưa chắc tô vàng.
 * - Xem trước chỉ để xem: server quy đổi và TỰ TÍNH lại khi lưu. Không có đường tự lưu.
 * - Ghi chú, cảnh báo, lỗi lấy NGUYÊN VĂN từ server; câu nhắc của biểu mẫu giống hệt web (lib/labelDraft.ts).
 * - Ảnh không được hiện lại hay lưu trên máy.
 * Ý tưởng biểu mẫu sửa được + nút nhân khẩu phần tham khảo Coxiety/FitAiHelper@4e8dafb (Hai Dong Nguyen); viết mới.
 */
import { useState } from "react";
import { Keyboard, Pressable, Text, TextInput, View } from "react-native";

import { ApiError } from "@/api/client";
import { labelApi } from "@/api/meals";
import {
  formatValue,
  MEAL_TYPES,
  type LabelAnalysis,
  type LabelNutrientKey,
  type MealType,
} from "@/api/types/meals";
import { Button, colors, Notice, SmallButton, styles } from "@/components/ui";
import {
  buildLabelDraft,
  labelBasisNeedsReview,
  labelDraftProblems,
  labelNameNeedsReview,
  labelPreview,
  labelSavePayload,
  servingMultiple,
  type LabelDraft,
} from "@/lib/labelDraft";
import { GRAM_STEPS, stepGrams } from "@/lib/photoDraft";
import { isUnauthorized, PhotoPicker, ScanGate, scanErrorText, type PickedPhoto, type ScanStatusState } from "./ScanAccess";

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

/** Ô tô vàng: số đọc chưa chắc / cần nhập. */
const HIGHLIGHT = { borderColor: colors.warnBorder, backgroundColor: colors.warnBg };

function Pill({ title, active, onPress, disabled }: { title: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        minHeight: 36,
        minWidth: 44,
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: active ? colors.brand : colors.border,
        backgroundColor: active ? "#ecfdf5" : colors.white,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ fontSize: 14, color: active ? colors.brandDark : colors.text, fontWeight: active ? "600" : "400" }}>
        {title}
      </Text>
    </Pressable>
  );
}

export function LabelScan({
  scan: access,
  date,
  initialMealType,
  onSaved,
  onCancel,
}: {
  scan: ScanStatusState;
  date: string;
  initialMealType: MealType;
  onSaved: () => void;
  onCancel: () => void;
}) {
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

  const analyze = async (photo: PickedPhoto) => {
    setError("");
    clearResult();
    setScanning(true);
    try {
      const data = await labelApi.analyze(photo);
      setResult(data);
      setDraft(buildLabelDraft(data));
      access.setRemaining(data.remaining_today);
    } catch (err) {
      if (isUnauthorized(err)) return;
      setError(scanErrorText(err, "Không đọc được nhãn lúc này. Vui lòng thử lại."));
      // 422 (không đọc được / không phải nhãn) vẫn tính lượt: tải lại số lượt
      if (err instanceof ApiError && [403, 422, 429].includes(err.status)) access.loadStatus();
    } finally {
      setScanning(false);
    }
  };

  const save = async () => {
    if (!draft || saving || labelDraftProblems(draft).length > 0) return;
    Keyboard.dismiss();
    setSaving(true);
    setError("");
    try {
      await labelApi.save(labelSavePayload(draft, mealType, date));
      clearResult();
      onSaved();
    } catch (err) {
      if (isUnauthorized(err)) return;
      setError(scanErrorText(err, "Không lưu được món này. Vui lòng thử lại."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScanGate scan={access} working={scanning || saving} onRevoked={clearResult}>
      {(status) => (
        <View style={{ gap: 12 }}>
          {!draft ? (
            <PhotoPicker
              status={status}
              scanning={scanning}
              disabled={saving}
              fileBase="nhan"
              busyText="Đang đọc nhãn… (có thể mất tới vài chục giây)"
              onPhoto={analyze}
              onError={setError}
            />
          ) : null}
          {error ? <Notice kind="error">{error}</Notice> : null}
          {result && draft ? (
            <LabelForm
              result={result}
              draft={draft}
              onChange={(patch) => setDraft((d) => (d ? { ...d, ...patch } : d))}
              mealType={mealType}
              onMealType={setMealType}
              saving={saving}
              onSave={save}
              onRescan={() => {
                Keyboard.dismiss();
                setError("");
                clearResult();
              }}
              onCancel={onCancel}
            />
          ) : null}
        </View>
      )}
    </ScanGate>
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
  const { label, unit } = NUTRIENT_LABELS[k];
  return (
    <View style={{ width: "48%", gap: 4 }}>
      <Text style={styles.label}>
        {label} ({unit}){k === "energy_kcal" ? <Text style={{ color: colors.errorText }}> *</Text> : null}
      </Text>
      <TextInput
        accessibilityLabel={`${label} (${unit})`}
        value={draft.values[k]}
        onChangeText={(text) => onChange({ values: { ...draft.values, [k]: text } })}
        keyboardType="decimal-pad"
        placeholder={k === "energy_kcal" ? "kcal in trên nhãn" : "không in trên nhãn"}
        placeholderTextColor="#9ca3af"
        style={[styles.input, uncertain && HIGHLIGHT]}
      />
    </View>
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
  const hasBasis = servingMultiple(draft, 1) !== null;
  const [otherOpen, setOtherOpen] = useState(() => OTHER_KEYS.some((k) => draft.values[k] !== ""));

  return (
    <View style={{ gap: 12 }}>
      <Notice kind="warn">{result.disclaimer}</Notice>
      {result.warnings.map((w) => (
        <Notice key={w} kind="error">
          {w}
        </Notice>
      ))}
      {result.notes.length > 0 ? (
        <View style={{ gap: 2 }}>
          {result.notes.map((n) => (
            <Text key={n} style={styles.muted}>
              {n}
            </Text>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 4 }}>
        <Text style={styles.label}>
          Tên sản phẩm <Text style={{ color: colors.errorText }}>*</Text>
        </Text>
        <TextInput
          accessibilityLabel="Tên sản phẩm"
          value={draft.name}
          maxLength={200}
          onChangeText={(name) => onChange({ name })}
          placeholder="vd. Sữa tươi ít đường"
          placeholderTextColor="#9ca3af"
          style={[styles.input, labelNameNeedsReview(result, draft) && HIGHLIGHT]}
        />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text style={styles.text}>Số liệu ghi trên</Text>
        <TextInput
          accessibilityLabel="Số g hoặc ml mà số liệu trên nhãn ghi theo"
          value={draft.basisAmountText}
          onChangeText={(basisAmountText) => onChange({ basisAmountText })}
          keyboardType="decimal-pad"
          style={[styles.input, { width: 84, paddingVertical: 6 }, labelBasisNeedsReview(result, draft) && HIGHLIGHT]}
        />
        <View
          accessibilityRole="radiogroup"
          style={[
            { flexDirection: "row", gap: 4, padding: 3, borderRadius: 10, backgroundColor: "#f3f4f6" },
            uncertain.has("unit") && { backgroundColor: colors.warnBg },
          ]}
        >
          {(["g", "ml"] as const).map((u) => (
            <Pill key={u} title={u} active={unit === u} onPress={() => onChange({ unit: u })} />
          ))}
        </View>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 }}>
        {MAIN_KEYS.map((k) => (
          <NutrientInput key={k} k={k} draft={draft} uncertain={uncertain.has(k)} onChange={onChange} />
        ))}
      </View>
      <View style={[styles.card, { gap: 8, paddingVertical: 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: otherOpen }}
          onPress={() => setOtherOpen((o) => !o)}
          hitSlop={6}
        >
          <Text style={styles.text}>{otherOpen ? "▾" : "▸"} Chất khác (nếu có)</Text>
        </Pressable>
        {otherOpen ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 }}>
            {OTHER_KEYS.map((k) => (
              <NutrientInput key={k} k={k} draft={draft} uncertain={uncertain.has(k)} onChange={onChange} />
            ))}
          </View>
        ) : null}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={styles.label}>
          Lượng ăn ({unit}) <Text style={{ color: colors.errorText }}>*</Text>
        </Text>
        <TextInput
          accessibilityLabel={`Lượng ăn (${unit})`}
          value={draft.amountText}
          onChangeText={(amountText) => onChange({ amountText })}
          keyboardType="decimal-pad"
          style={[styles.input, { width: 140 }]}
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {MULTIPLES.map(([factor, text]) => (
            <Pill
              key={text}
              title={`${text} (${servingMultiple(draft, factor) ?? "?"} ${unit})`}
              active={false}
              disabled={!hasBasis}
              onPress={() => onChange({ amountText: servingMultiple(draft, factor)! })}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {GRAM_STEPS.map((step) => (
            <Pill
              key={step}
              title={step > 0 ? `+${step}` : String(step)}
              active={false}
              onPress={() => onChange({ amountText: stepGrams(draft.amountText, step) })}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <Text style={styles.label}>Bữa</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {MEAL_TYPES.map((t) => (
            <Pill key={t.value} title={t.label} active={mealType === t.value} onPress={() => onMealType(t.value)} />
          ))}
        </View>
      </View>

      <View style={[styles.card, { gap: 4, backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" }]}>
        {preview ? (
          <Text style={[styles.text, { color: colors.text }]}>
            Xem trước ({draft.amountText} {unit}):{" "}
            <Text style={{ fontWeight: "700" }}>{formatValue(preview.energy_kcal, "kcal")}</Text> · đạm{" "}
            {formatValue(preview.protein_g, "g")} · béo {formatValue(preview.fat_g, "g")} · carb{" "}
            {formatValue(preview.carb_g, "g")} · xơ {formatValue(preview.fiber_g, "g")}
          </Text>
        ) : (
          <Text style={styles.muted}>Điền đủ số liệu và lượng ăn để xem trước.</Text>
        )}
        <Text style={styles.muted}>Chỉ để xem; hệ thống tự tính lại khi lưu.</Text>
      </View>

      {problems.length > 0 ? (
        <View style={{ gap: 2 }}>
          {problems.map((p) => (
            <Text key={p} style={{ color: colors.errorText, fontSize: 12 }}>
              {p}
            </Text>
          ))}
        </View>
      ) : null}
      <Button title="Lưu" onPress={onSave} loading={saving} disabled={problems.length > 0} />
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 24 }}>
        <SmallButton title="Quét lại" tone="muted" onPress={onRescan} disabled={saving} />
        <SmallButton title="Huỷ" tone="muted" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}
