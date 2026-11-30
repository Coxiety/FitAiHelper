/**
 * Quét ảnh bữa ăn (POST /meals/analyze-photo) trong màn thêm món — giống frontend/src/components/meals/PhotoScan.tsx:
 *   1. Chưa đồng ý → hiện NGUYÊN VĂN câu thông báo của server + ô đánh dấu + "Đồng ý" (PUT /meals/photo-consent);
 *      có "Rút lại đồng ý" (DELETE).
 *   2. Chụp (camera, xin quyền khi cần) hoặc chọn từ thư viện (bộ chọn của hệ thống, không cần quyền thư viện) bằng
 *      expo-image-picker: chỉ ảnh, quality 0.7, exif: false, iOS trả bản JPEG tương thích. Server vẫn tự xoá EXIF/GPS
 *      và thu nhỏ lại (chốt chặn chính). Ảnh tạm của bộ chọn nằm trong bộ nhớ đệm của app; app không lưu ảnh ở đâu khác.
 *   3. Xem lại (G11, giống web G10): mục CHỌN SẴN khi server chắc; "Đổi" mở các mục khác (mục gần giống đóng sẵn) và ô
 *      tìm món khác; nút "Bỏ" / "Hoàn tác" (không dùng vuốt: chưa có react-native-gesture-handler). Từ nhiều nghĩa, chỉ
 *      có dạng sống, chưa có trong dữ liệu: không chọn sẵn. Số gam ƯỚC LƯỢNG, sửa bằng ô nhập hoặc nút ±. Tổng kcal ở
 *      đầu; đồ ăn kèm chỉ ghi chú, chưa tính. Món gộp là lựa chọn "Ghi cả món". Không dòng nào được tự lưu.
 *   4. "Lưu N món" → POST /meals từng món (server tính số liệu). Lỗi giữa chừng: dòng đã lưu được đánh dấu.
 *
 * Phỏng theo Coxiety/FitAiHelper@6bd9281, 4e8dafb (Hai Dong Nguyen): mobile/src/app/scan-meal.tsx (chụp/chọn ảnh,
 * danh sách sửa được, câu "ảnh 2D"). Viết lại với bước đồng ý, chọn mục khi mơ hồ, lưu qua POST /meals, và đặt thành
 * thẻ trong màn thêm món (dùng chung header iOS tự vẽ, ngày và bữa đang ghi) thay cho màn riêng.
 */
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from "react-native";

import { ApiError } from "@/api/client";
import { foodsApi, mealsApi, photoApi } from "@/api/meals";
import {
  formatValue,
  MEAL_TYPES,
  PREPARATION_LABELS,
  scalePreview,
  type FoodSearchItem,
  type MealType,
  type PhotoAnalysis,
  type PhotoDishOption,
  type PhotoScanStatus,
} from "@/api/types/meals";
import { Badge, Button, colors, ErrorRetry, Notice, SmallButton, styles } from "@/components/ui";
import { parseGrams } from "@/lib/grams";
import {
  buildDishRow,
  buildPhotoDraft,
  GRAM_STEPS,
  photoMealTotal,
  rowReady,
  splitOptions,
  stepGrams,
  type PhotoDraftRow,
} from "@/lib/photoDraft";
import { PreparationBadge, SourceBadge } from "./FoodSearch";

/** Câu lỗi của server cho các mã đã biết (đều là câu chung, không chứa chi tiết nội bộ); lỗi mạng giữ câu của client. */
const SERVER_TEXT_STATUSES = new Set([0, 403, 413, 415, 422, 429, 503]);

function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError && SERVER_TEXT_STATUSES.has(err.status) && err.message ? err.message : fallback;
}

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 0.7,
  exif: false,
  allowsEditing: false,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

function mb(bytes: number): string {
  return (bytes / (1024 * 1024)).toLocaleString("vi-VN");
}

function Checkbox({ checked, label, onToggle, disabled }: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onToggle}
      hitSlop={6}
      style={{
        width: 22,
        height: 22,
        borderRadius: 5,
        borderWidth: 2,
        borderColor: disabled ? colors.border : colors.brand,
        backgroundColor: checked ? colors.brand : colors.white,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked ? <Text style={{ color: colors.white, fontSize: 14, fontWeight: "700" }}>✓</Text> : null}
    </Pressable>
  );
}

function ConsentBox({ status, busy, onConsent }: { status: PhotoScanStatus; busy: boolean; onConsent: () => void }) {
  const [checked, setChecked] = useState(false);
  const label = `Tôi đã đọc và đồng ý gửi ảnh bữa ăn tới ${status.provider} để nhận diện món.`;
  return (
    <View style={[styles.card, { gap: 10, backgroundColor: "#f0f9ff", borderColor: "#bae6fd" }]}>
      <Text style={[styles.text, { fontWeight: "600", color: colors.text }]}>Trước khi quét ảnh</Text>
      <Text style={[styles.text, { lineHeight: 20 }]}>{status.notice}</Text>
      <Text style={styles.muted}>
        Mỗi ngày {status.daily_limit} lượt quét, ảnh tối đa {mb(status.max_bytes)} MB (JPEG, PNG, WebP).
      </Text>
      <Pressable onPress={() => setChecked((c) => !c)} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <Checkbox checked={checked} label={label} onToggle={() => setChecked((c) => !c)} />
        <Text style={[styles.text, { flex: 1 }]}>{label}</Text>
      </Pressable>
      <Button title="Đồng ý" onPress={onConsent} loading={busy} disabled={!checked} />
    </View>
  );
}

function OptionChip({ food, active, onPick }: { food: FoodSearchItem; active: boolean; onPick: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPick}
      style={({ pressed }) => ({
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? colors.brand : colors.border,
        backgroundColor: active ? colors.brand : pressed ? "#f3f4f6" : colors.white,
        paddingHorizontal: 10,
        paddingVertical: 6,
      })}
    >
      <Text style={{ fontSize: 13, color: active ? colors.white : colors.text }}>
        {food.name_vi} · {PREPARATION_LABELS[food.preparation]} · {food.source.label}
      </Text>
    </Pressable>
  );
}

function Chips({ foods, chosenId, onPick }: { foods: FoodSearchItem[]; chosenId?: number; onPick: (f: FoodSearchItem) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {foods.map((o) => (
        <OptionChip key={o.id} food={o} active={chosenId === o.id} onPick={() => onPick(o)} />
      ))}
    </View>
  );
}

/** Bảng "Đổi": mục khác của thành phần (mục gần giống để riêng, đóng sẵn) + ô tìm món khác (GET /foods). */
function ChangePanel({ row, onPick }: { row: PhotoDraftRow; onPick: (food: FoodSearchItem) => void }) {
  const { matches, similar } = splitOptions(row.item?.options ?? []);
  const [showSimilar, setShowSimilar] = useState(false);
  const [q, setQ] = useState(row.item?.name ?? "");
  const [found, setFound] = useState<FoodSearchItem[] | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const search = async () => {
    const text = q.trim();
    if (!text || loading) return;
    Keyboard.dismiss();
    setLoading(true);
    setMessage("");
    try {
      const res = await foodsApi.search(text);
      if (res.status === "ambiguous" && res.ambiguity) {
        setFound([]);
        setMessage(
          `“${res.ambiguity.term}” có nhiều nghĩa: ${res.ambiguity.meanings.map((m) => m.label).join("; ")}. Hãy gõ cụ thể hơn.`,
        );
      } else {
        setFound(res.items);
        if (res.raw_only) setMessage(res.raw_only.note);
        else if (res.items.length === 0) setMessage("Không tìm thấy mục nào.");
        else if (res.items.every((i) => i.is_suggestion)) setMessage("Không có mục đúng tên; các mục dưới chỉ gần giống (thực phẩm khác).");
      }
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) setMessage("Không tìm được lúc này. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ gap: 8, borderRadius: 8, backgroundColor: "#f9fafb", padding: 8 }}>
      {matches.length > 0 ? <Chips foods={matches} chosenId={row.chosen?.id} onPick={onPick} /> : null}
      {similar.length > 0 ? (
        <View style={{ gap: 6 }}>
          <SmallButton
            title={`${showSimilar ? "Ẩn" : "Xem"} mục gần giống (thực phẩm khác) · ${similar.length}`}
            tone="muted"
            onPress={() => setShowSimilar((v) => !v)}
          />
          {showSimilar ? <Chips foods={similar} chosenId={row.chosen?.id} onPick={onPick} /> : null}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <TextInput
          accessibilityLabel="Tìm món khác theo tên"
          placeholder="Tìm món khác theo tên"
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => void search()}
          returnKeyType="search"
          style={[styles.input, { flex: 1, paddingVertical: 6 }]}
        />
        <SmallButton title={loading ? "Đang tìm…" : "Tìm"} onPress={() => void search()} disabled={loading} />
      </View>
      {message ? <Text style={{ color: colors.warnText, fontSize: 12 }}>{message}</Text> : null}
      {found && found.length > 0 ? <Chips foods={found} chosenId={row.chosen?.id} onPick={onPick} /> : null}
    </View>
  );
}

function StepButton({ delta, disabled, onPress }: { delta: number; disabled: boolean; onPress: () => void }) {
  const title = delta > 0 ? `+${delta}` : String(delta);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${delta > 0 ? "Thêm" : "Bớt"} ${Math.abs(delta)} gam`}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        borderRadius: 6,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? "#f3f4f6" : colors.white,
        paddingHorizontal: 8,
        paddingVertical: 6,
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Text style={{ fontSize: 13, color: colors.text }}>{title}</Text>
    </Pressable>
  );
}

function DraftRow({ row, onChange }: { row: PhotoDraftRow; onChange: (patch: Partial<PhotoDraftRow>) => void }) {
  const { item, chosen } = row;
  const grams = parseGrams(row.gramsText);
  const autoPicked = item?.status === "match" && chosen?.id === item.food?.id;
  // Chưa có mục nào được chọn thì mở sẵn bảng "Đổi" để người dùng chọn / tìm
  const [changing, setChanging] = useState(chosen === null);

  if (!row.include) {
    return (
      <View style={[styles.card, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderStyle: "dashed" }]}>
        <Text style={[styles.muted, { textDecorationLine: "line-through", flex: 1 }]}>{row.label}</Text>
        <SmallButton title="Hoàn tác" onPress={() => onChange({ include: true })} />
      </View>
    );
  }

  return (
    <View style={[styles.card, { gap: 8 }, row.saved && { borderColor: "#bbf7d0", backgroundColor: "#f0fdf4" }]}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.text, { fontWeight: "600", color: colors.text }]}>{row.label}</Text>
          {item ? (
            <Text style={styles.muted}>
              Trong ảnh: {item.display_name}
              {item.cooking && item.cooking !== "không rõ" ? ` · ${item.cooking}` : ""}
            </Text>
          ) : null}
        </View>
        {row.saved ? (
          <Text style={{ color: colors.brand, fontSize: 12, fontWeight: "600" }}>Đã lưu</Text>
        ) : (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <SmallButton
              title={chosen ? "Đổi" : item?.status === "choose" ? "Chọn mục" : "Tìm món khác"}
              onPress={() => setChanging((v) => !v)}
            />
            <SmallButton title="Bỏ" tone="muted" accessibilityLabel={`Bỏ ${row.label}`} onPress={() => onChange({ include: false })} />
          </View>
        )}
      </View>

      {chosen ? (
        <View style={{ gap: 4 }}>
          <Text style={[styles.text, { color: colors.text }]}>{chosen.name_vi}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            <PreparationBadge value={chosen.preparation} />
            <SourceBadge label={chosen.source.label} />
            {autoPicked ? <Badge text="chọn sẵn" bg="#ecfdf5" fg={colors.brandDark} /> : null}
            {item?.side ? <Badge text="đồ ăn kèm" bg="#f3f4f6" fg={colors.text} /> : null}
            {autoPicked && item?.approx_label ? <Badge text={item.approx_label} bg={colors.warnBg} fg={colors.warnText} /> : null}
          </View>
        </View>
      ) : null}
      {item?.note && (!chosen || autoPicked) ? <Notice kind="warn">{item.note}</Notice> : null}

      {changing && !row.saved ? (
        <ChangePanel
          row={row}
          onPick={(food) => {
            onChange({ chosen: food });
            setChanging(false);
          }}
        />
      ) : null}

      {chosen ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>
            Số gam (ước lượng{item?.grams_source === "default" ? ", khẩu phần mặc định của nhóm" : ""})
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {GRAM_STEPS.filter((d) => d < 0).map((d) => (
              <StepButton key={d} delta={d} disabled={row.saved} onPress={() => onChange({ gramsText: stepGrams(row.gramsText, d) })} />
            ))}
            <TextInput
              accessibilityLabel={`Số gam ${row.label}`}
              value={row.gramsText}
              onChangeText={(t) => onChange({ gramsText: t })}
              keyboardType="decimal-pad"
              selectTextOnFocus
              editable={!row.saved}
              style={[styles.input, { width: 72, paddingVertical: 6, textAlign: "center" }]}
            />
            {GRAM_STEPS.filter((d) => d > 0).map((d) => (
              <StepButton key={d} delta={d} disabled={row.saved} onPress={() => onChange({ gramsText: stepGrams(row.gramsText, d) })} />
            ))}
          </View>
          {grams !== null ? (
            <Text style={{ color: colors.brandDark, fontSize: 12 }}>
              ≈ {formatValue(scalePreview(chosen.per_100g.energy_kcal, grams), "kcal")} · protein{" "}
              {formatValue(scalePreview(chosen.per_100g.protein_g, grams), "g")} · chất béo{" "}
              {formatValue(scalePreview(chosen.per_100g.fat_g, grams), "g")} · carb{" "}
              {formatValue(scalePreview(chosen.per_100g.carb_g, grams), "g")}
            </Text>
          ) : !row.saved ? (
            <Text style={{ color: colors.errorText, fontSize: 12 }}>Nhập số gam lớn hơn 0 và tối đa 5000 g.</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Tổng kcal của bữa (ước lượng), đồ ăn kèm chưa tính, ghi chú về số gam. */
function MealTotal({ result, rows }: { result: PhotoAnalysis; rows: PhotoDraftRow[] }) {
  const total = photoMealTotal(rows);
  return (
    <View style={[styles.card, { gap: 4, backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" }]}>
      {result.dish_name ? <Text style={styles.muted}>Món nhận ra: {result.dish_name}</Text> : null}
      <Text style={{ fontSize: 17, fontWeight: "700", color: colors.text }}>
        Tổng bữa (ước lượng): {total.kcal.toLocaleString("vi-VN")} kcal
      </Text>
      <Text style={styles.muted}>
        Tính từ {total.counted} món đã chọn
        {total.pending > 0 ? ` · ${total.pending} món chưa chọn mục hoặc số gam chưa hợp lệ (chưa tính)` : ""}
        {total.missing > 0 ? ` · ${total.missing} món không có số liệu năng lượng` : ""}.
      </Text>
      <Text style={[styles.text, { fontSize: 13, fontWeight: "600" }]}>
        {result.extras_note}
        {result.extras.length > 0 ? ` Trong ảnh có: ${result.extras.join(", ")}.` : ""}
      </Text>
      <Text style={styles.muted}>{result.portion_note}</Text>
    </View>
  );
}

export function PhotoScan({
  date,
  initialMealType,
  onSaved,
}: {
  date: string;
  initialMealType: MealType;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<PhotoScanStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PhotoAnalysis | null>(null);
  const [rows, setRows] = useState<PhotoDraftRow[]>([]);
  // Món gộp đang dùng thay cho các thành phần; componentRows giữ các dòng thành phần để quay lại
  const [dish, setDish] = useState<PhotoDishOption | null>(null);
  const [componentRows, setComponentRows] = useState<PhotoDraftRow[]>([]);
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [saving, setSaving] = useState(false);

  const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401; // client đã đăng xuất

  const loadStatus = useCallback(() => {
    setStatusError("");
    photoApi
      .status()
      .then(setStatus)
      .catch((err) => {
        if (!isUnauthorized(err)) setStatusError(errorText(err, "Không tải được trạng thái quét ảnh lúc này."));
      });
  }, []);

  useEffect(loadStatus, [loadStatus]);

  const consent = async () => {
    setBusy(true);
    try {
      setStatus(await photoApi.consent());
    } catch (err) {
      if (!isUnauthorized(err)) setStatusError(errorText(err, "Không ghi nhận được đồng ý lúc này. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    try {
      setStatus(await photoApi.revoke());
      setResult(null);
      setRows([]);
      setDish(null);
    } catch (err) {
      if (!isUnauthorized(err)) setStatusError(errorText(err, "Không rút lại được đồng ý lúc này. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  };

  const scan = async (source: "camera" | "library") => {
    if (!status) return;
    setError("");
    if (source === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError("Chưa có quyền dùng camera. Bật quyền camera cho FitAI trong Cài đặt, hoặc chọn ảnh từ thư viện.");
        return;
      }
    }
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
          : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
    } catch {
      setError("Không mở được camera hoặc thư viện ảnh.");
      return;
    }
    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];
    const mimeType = asset.mimeType ?? "image/jpeg";
    if (!status.accepted_types.includes(mimeType)) {
      setError("Chỉ nhận ảnh JPEG, PNG hoặc WebP. Hãy chọn ảnh khác.");
      return;
    }
    if (asset.fileSize && asset.fileSize > status.max_bytes) {
      setError(`Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn ${mb(status.max_bytes)} MB.`);
      return;
    }
    setResult(null);
    setRows([]);
    setDish(null);
    setScanning(true);
    try {
      const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
      // Tên tệp cố định: không gửi tên gốc trong máy (có thể chứa ngày giờ / thông tin riêng)
      const data = await photoApi.analyze({ uri: asset.uri, mimeType, name: `bua-an.${ext}` });
      setResult(data);
      setRows(buildPhotoDraft(data.items));
      setStatus((s) => (s ? { ...s, remaining_today: data.remaining_today, used_today: s.daily_limit - data.remaining_today } : s));
    } catch (err) {
      if (isUnauthorized(err)) return;
      setError(errorText(err, "Không quét được ảnh lúc này. Vui lòng thử lại."));
      if (err instanceof ApiError && (err.status === 403 || err.status === 429)) loadStatus();
    } finally {
      setScanning(false);
    }
  };

  const updateRow = (key: string, patch: Partial<PhotoDraftRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const ready = rows.filter(rowReady);
  const anySaved = rows.some((r) => r.saved);

  const chooseDish = (option: PhotoDishOption) => {
    setComponentRows(rows);
    setRows([buildDishRow(option)]);
    setDish(option);
  };
  const chooseComponents = () => {
    setRows(componentRows);
    setDish(null);
  };

  const save = async () => {
    if (ready.length === 0 || saving) return;
    setSaving(true);
    setError("");
    for (const row of ready) {
      try {
        await mealsApi.create({ food_id: row.chosen!.id, grams: parseGrams(row.gramsText)!, meal_type: mealType, eaten_on: date });
        updateRow(row.key, { saved: true });
      } catch (err) {
        if (isUnauthorized(err)) return;
        setError(
          errorText(err, `Không lưu được "${row.label}". Các món đã lưu được đánh dấu; bấm Lưu để thử lại.`),
        );
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    onSaved();
  };

  if (statusError && !status) return <ErrorRetry message={statusError} onRetry={loadStatus} />;
  if (!status) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ActivityIndicator color={colors.brand} />
        <Text style={styles.muted}>Đang tải…</Text>
      </View>
    );
  }
  if (status.daily_limit === 0) {
    return <Text style={styles.muted}>Chức năng quét ảnh đang tắt. Bạn vẫn có thể tìm hoặc duyệt danh mục.</Text>;
  }
  if (!status.consented) {
    return (
      <View style={{ gap: 8 }}>
        <ConsentBox status={status} busy={busy} onConsent={consent} />
        {statusError ? <Notice kind="error">{statusError}</Notice> : null}
      </View>
    );
  }

  const blocked = scanning || saving || status.remaining_today === 0;
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.muted}>
        Còn {status.remaining_today}/{status.daily_limit} lượt quét hôm nay · ảnh gửi tới {status.provider}, không lưu trên
        FitAI
      </Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="Chụp ảnh" onPress={() => void scan("camera")} disabled={blocked} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Chọn từ thư viện" variant="secondary" onPress={() => void scan("library")} disabled={blocked} />
        </View>
      </View>
      {scanning ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.muted}>Đang nhận diện… (có thể mất tới vài chục giây)</Text>
        </View>
      ) : null}
      {status.remaining_today === 0 ? (
        <Notice kind="warn">Bạn đã dùng hết lượt quét hôm nay. Lượt mới được tính lại lúc 0 giờ (giờ Việt Nam).</Notice>
      ) : null}
      {statusError ? <Notice kind="error">{statusError}</Notice> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}

      {result ? (
        <View style={{ gap: 10 }}>
          <Notice kind="warn">{result.disclaimer}</Notice>
          <MealTotal result={result} rows={rows} />
          {result.dish_options.length > 0 && !anySaved ? (
            <View style={[styles.card, { gap: 6 }]}>
              {dish ? (
                <>
                  <Text style={styles.text}>
                    Đang ghi cả món: {dish.food.name_vi} ({dish.food.source.label})
                  </Text>
                  <Button title="Tách thành phần" variant="secondary" onPress={chooseComponents} />
                </>
              ) : (
                <>
                  <Text style={styles.muted}>
                    Bảng có món gộp do quản trị viên nhập; có thể ghi cả món thay cho các thành phần:
                  </Text>
                  {result.dish_options.map((d) => (
                    <Button key={d.food.id} title={`Ghi cả món: ${d.food.name_vi}`} variant="secondary" onPress={() => chooseDish(d)} />
                  ))}
                </>
              )}
            </View>
          ) : null}
          {rows.map((row) => (
            <DraftRow key={row.key} row={row} onChange={(patch) => updateRow(row.key, patch)} />
          ))}
          <View style={styles.field}>
            <Text style={styles.label}>Bữa</Text>
            <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {MEAL_TYPES.map((t) => {
                const active = t.value === mealType;
                return (
                  <Pressable
                    key={t.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active, disabled: saving }}
                    disabled={saving}
                    onPress={() => setMealType(t.value)}
                    style={{
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: active ? colors.brand : colors.border,
                      backgroundColor: active ? colors.brand : colors.white,
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ color: active ? colors.white : colors.text }}>{t.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Button
            title={ready.length > 0 ? `Lưu ${ready.length} món` : "Chọn món để lưu"}
            onPress={save}
            loading={saving}
            disabled={ready.length === 0}
          />
          <Text style={styles.muted}>Giá trị lưu vào nhật ký do hệ thống tính từ bảng thực phẩm theo số gam bạn nhập.</Text>
        </View>
      ) : null}

      <View style={{ alignItems: "flex-start" }}>
        <SmallButton title="Rút lại đồng ý gửi ảnh" tone="muted" onPress={revoke} disabled={busy || scanning || saving} />
      </View>
    </View>
  );
}
