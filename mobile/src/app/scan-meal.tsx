/**
 * Màn chụp ảnh / tải ảnh món ăn từ nút + (dao & nĩa) ở giữa thanh điều hướng:
 *   1. Chụp bằng Camera hoặc chọn ảnh từ Thư viện (expo-image-picker)
 *   2. Gửi lên POST /meals/analyze-photo — AI tự phân biệt ảnh MÓN ĂN thật vs ảnh BẢNG NUTRITION FACTS
 *   3. Tuỳ loại ảnh mà hiển thị luồng khớp từ điển (dish) hoặc biểu mẫu chỉ số bao bì chỉnh được (nutrition_label).
 */
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { friendlyError } from "@/api/client";
import { labelApi, mealsApi } from "@/api/meals";
import {
  analyzeSmartPhoto,
  scanPalette,
  type AnalyzeMealPhotoResult,
  type DetectedFoodItem,
  type NutritionLabelInfo,
} from "@/api/photo-scan-extras";
import { bodyMetricsApi } from "@/api/progress";
import {
  formatValue,
  MEAL_TYPES,
  todayVN,
  type FoodSearchItem,
  type MealType,
} from "@/api/types/meals";
import { AddMealDetails } from "@/components/meals/AddMealDetails";
import { FoodSearch } from "@/components/meals/FoodSearch";
import { Badge, Button, colors, Notice, SmallButton, styles } from "@/components/ui";
import { parseMeasure, weightValid, WEIGHT_ERROR } from "@/lib/bodyMetrics";
import { fullDate } from "@/lib/dates";
import { parseGrams } from "@/lib/grams";
import { labelPreview, type LabelDraft } from "@/lib/labelDraft";

interface EditableDetected extends DetectedFoodItem {
  selected: boolean;
  gramsText: string;
}

interface LabelFormState {
  productName: string;
  gramsText: string;
  kcalText: string;
  proteinText: string;
  fatText: string;
  carbText: string;
  fiberText: string;
}

function numToText(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "";
  return String(Math.round(v * 10) / 10);
}

function parseOptionalNumber(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
}

function scaleOptional(base: number | null, factor: number): string {
  if (base === null || !Number.isFinite(base)) return "";
  return String(Math.round(base * factor * 10) / 10);
}

function scaleItemValue(baseVal: number | null, origGrams: number, nextGrams: number | null): string {
  if (baseVal === null || origGrams <= 0 || nextGrams === null) return "—";
  const scaled = (baseVal * nextGrams) / origGrams;
  return scaled.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Chuỗi khẩu phần trên nhãn đã có sẵn số g/ml (vd. "2 bánh (19g)") thì không ghép thêm "(19g)" lần nữa. */
const HAS_AMOUNT_RE = /\d+(?:[.,]\d+)?\s*(?:g|ml)\b/i;

function servingLabel(info: NutritionLabelInfo): string {
  const text = info.serving_size_text.trim();
  return HAS_AMOUNT_RE.test(text) ? text : `${text} (${info.serving_grams}g)`;
}

/**
 * Xem trước số liệu của lượng ăn, dùng lại labelPreview của LabelScan (làm tròn như server). Ở màn này các ô số liệu
 * đã là số của chính lượng ăn (đi theo ô lượng ăn), nên X = lượng ăn; khớp với dữ liệu gửi lên /meals/from-label
 * (per_serving, serving_amount = lượng ăn). Chỉ để hiển thị.
 */
function smartLabelPreview(form: LabelFormState) {
  const draft: LabelDraft = {
    name: form.productName,
    unit: "g",
    basisAmountText: form.gramsText,
    values: {
      energy_kcal: form.kcalText,
      protein_g: form.proteinText,
      fat_g: form.fatText,
      carb_g: form.carbText,
      fiber_g: form.fiberText,
    },
    amountText: form.gramsText,
    amountEdited: true,
  };
  return labelPreview(draft);
}

function defaultMealType(): MealType {
  const hourVN = (new Date().getUTCHours() + 7) % 24;
  if (hourVN < 10) return "sang";
  if (hourVN < 15) return "trua";
  if (hourVN < 21) return "toi";
  return "phu";
}

function finishAndReturn() {
  if (router.canGoBack()) router.back();
  else router.replace("/meals");
}

export default function ScanMealScreen() {
  const params = useLocalSearchParams<{ date?: string; meal?: string; auto?: string }>();
  const targetDate = typeof params.date === "string" && DATE_RE.test(params.date) ? params.date : todayVN();
  const fromParam = MEAL_TYPES.find((t) => t.value === params.meal)?.value;
  const didAutoOpen = useRef(false);

  const [image, setImage] = useState<{ uri: string; mimeType: string; fileName: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalyzeMealPhotoResult | null>(null);
  const [items, setItems] = useState<EditableDetected[]>([]);
  const [baseLabel, setBaseLabel] = useState<NutritionLabelInfo | null>(null);
  const [labelForm, setLabelForm] = useState<LabelFormState | null>(null);
  const [scaleWeightText, setScaleWeightText] = useState("");
  const [mealType, setMealType] = useState<MealType>(() => fromParam ?? defaultMealType());
  const [selectedFood, setSelectedFood] = useState<FoodSearchItem | null>(null);

  const runAnalysis = async (asset: { uri: string; mimeType: string; fileName: string }, note: string) => {
    setAnalyzing(true);
    setError("");
    setResult(null);
    setItems([]);
    setBaseLabel(null);
    setLabelForm(null);
    setScaleWeightText("");
    try {
      const res = await analyzeSmartPhoto(asset.uri, asset.mimeType, asset.fileName, note);
      setResult(res);
      setMealType(fromParam ?? res.meal_type);
      if (res.photo_type === "weight_scale" && res.scale_reading) {
        setScaleWeightText(String(res.scale_reading.weight_kg).replace(".", ","));
      } else if (res.photo_type === "nutrition_label" && res.nutrition_label) {
        const lbl = res.nutrition_label;
        setBaseLabel(lbl);
        setLabelForm({
          productName: lbl.product_name,
          gramsText: numToText(lbl.serving_grams),
          kcalText: numToText(lbl.energy_kcal),
          proteinText: numToText(lbl.protein_g),
          fatText: numToText(lbl.fat_g),
          carbText: numToText(lbl.carb_g),
          fiberText: numToText(lbl.fiber_g),
        });
      } else {
        setItems(
          res.items.map((it) => ({
            ...it,
            selected: it.matched && it.food_id !== null,
            gramsText: String(Math.round(it.grams)),
          })),
        );
      }
    } catch (err) {
      setError(friendlyError(err, "Không thể nhận diện ảnh này. Vui lòng thử lại."));
    } finally {
      setAnalyzing(false);
    }
  };

  const applyLabelMultiplier = (mult: number) => {
    if (!baseLabel || !labelForm) return;
    setLabelForm({
      ...labelForm,
      gramsText: scaleOptional(baseLabel.serving_grams, mult),
      kcalText: scaleOptional(baseLabel.energy_kcal, mult),
      proteinText: scaleOptional(baseLabel.protein_g, mult),
      fatText: scaleOptional(baseLabel.fat_g, mult),
      carbText: scaleOptional(baseLabel.carb_g, mult),
      fiberText: scaleOptional(baseLabel.fiber_g, mult),
    });
  };

  const handleLabelGramsChange = (text: string) => {
    if (!labelForm) return;
    const g = parseGrams(text);
    if (baseLabel && baseLabel.serving_grams > 0 && g !== null) {
      const factor = g / baseLabel.serving_grams;
      setLabelForm({
        ...labelForm,
        gramsText: text,
        kcalText: scaleOptional(baseLabel.energy_kcal, factor),
        proteinText: scaleOptional(baseLabel.protein_g, factor),
        fatText: scaleOptional(baseLabel.fat_g, factor),
        carbText: scaleOptional(baseLabel.carb_g, factor),
        fiberText: scaleOptional(baseLabel.fiber_g, factor),
      });
    } else {
      setLabelForm({ ...labelForm, gramsText: text });
    }
  };

  const pickImage = async (source: "camera" | "library") => {
    setError("");
    try {
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Cần quyền Camera", "Vui lòng cấp quyền máy ảnh để chụp hình món ăn.");
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Cần quyền Thư viện ảnh", "Vui lòng cấp quyền truy cập ảnh để đăng tải hình món ăn.");
          return;
        }
      }

      const picked =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              quality: 0.8,
              allowsEditing: false,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              quality: 0.8,
              allowsEditing: false,
            });

      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const selected = {
        uri: asset.uri,
        mimeType: asset.mimeType || "image/jpeg",
        fileName: asset.fileName || `meal_${Date.now()}.jpg`,
      };
      setImage(selected);
      await runAnalysis(selected, caption);
    } catch {
      setError(
        source === "camera"
          ? "Không mở được máy ảnh trên thiết bị này. Bạn có thể chọn ảnh từ thư viện."
          : "Không mở được thư viện ảnh. Vui lòng thử lại.",
      );
    }
  };

  useEffect(() => {
    if (didAutoOpen.current) return;
    if (params.auto !== "camera") return;
    didAutoOpen.current = true;
    // auto=camera chỉ dùng một lần: nếu màn bị mount lại, effect không tự mở camera lần nữa
    router.setParams({ auto: undefined });
    const t = setTimeout(() => {
      void pickImage("camera");
    }, 180);
    return () => clearTimeout(t);
  }, [params.auto]);

  const toggleItem = (idx: number) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, selected: !it.selected } : it)));
  };

  const updateGrams = (idx: number, val: string) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, gramsText: val } : it)));
  };

  const validSelected = items.filter((it) => it.selected && it.food_id !== null && parseGrams(it.gramsText) !== null);
  const labelGramsValid = labelForm ? parseGrams(labelForm.gramsText) : null;
  const canSaveLabel =
    result?.photo_type === "nutrition_label" &&
    !!labelForm &&
    labelForm.productName.trim().length > 0 &&
    labelGramsValid !== null;
  const scaleWeightOk = result?.photo_type === "weight_scale" && weightValid(scaleWeightText);

  const handleSaveScale = async () => {
    if (!scaleWeightOk || saving) return;
    setSaving(true);
    setError("");
    try {
      const kg = parseMeasure(scaleWeightText);
      await bodyMetricsApi.upsert({ measured_on: targetDate, weight_kg: kg });
      Alert.alert(
        "Đã cập nhật cân nặng",
        `Đã ghi ${kg.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} kg cho ngày ${fullDate(targetDate)}.`,
        [
          { text: "Xem cân nặng", onPress: () => router.replace("/body-metrics") },
          { text: "Đóng", onPress: finishAndReturn },
        ],
      );
    } catch (err) {
      setError(friendlyError(err, "Không lưu được cân nặng. Vui lòng thử lại."));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDish = async () => {
    if (validSelected.length === 0 || saving) return;
    setSaving(true);
    setError("");
    try {
      await Promise.all(
        validSelected.map((it) =>
          mealsApi.create({
            food_id: it.food_id!,
            grams: parseGrams(it.gramsText)!,
            meal_type: mealType,
            eaten_on: targetDate,
          }),
        ),
      );
      Alert.alert("Đã lưu bữa ăn", `Đã ghi ${validSelected.length} món vào nhật ký.`, [
        { text: "Xem nhật ký", onPress: finishAndReturn },
      ]);
    } catch (err) {
      setError(friendlyError(err, "Không lưu được bữa ăn. Vui lòng thử lại."));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLabel = async () => {
    if (!canSaveLabel || !labelForm || labelGramsValid === null || saving) return;
    setSaving(true);
    setError("");
    try {
      await labelApi.save({
        name: labelForm.productName.trim(),
        unit: "g",
        serving_text: result?.nutrition_label?.serving_size_text || null,
        basis: "per_serving",
        serving_amount: labelGramsValid,
        nutrients: {
          energy_kcal: parseOptionalNumber(labelForm.kcalText) ?? 0,
          protein_g: parseOptionalNumber(labelForm.proteinText),
          fat_g: parseOptionalNumber(labelForm.fatText),
          carb_g: parseOptionalNumber(labelForm.carbText),
          fiber_g: parseOptionalNumber(labelForm.fiberText),
        },
        grams: labelGramsValid,
        meal_type: mealType,
        eaten_on: targetDate,
      });
      Alert.alert("Đã lưu từ nhãn Nutrition Facts", `Đã ghi “${labelForm.productName.trim()}” vào nhật ký.`, [
        { text: "Xem nhật ký", onPress: finishAndReturn },
      ]);
    } catch (err) {
      setError(friendlyError(err, "Không lưu được sản phẩm từ nhãn. Vui lòng thử lại."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: "Quét ảnh thông minh", headerBackTitle: "Đóng" }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        {/* Hai nút lớn: Chụp ảnh hoặc Tải ảnh từ thư viện */}
        <View style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                backgroundColor: scanPalette.brandSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="restaurant" size={18} color={colors.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Ghi bữa ăn &amp; Nhận diện ảnh</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>
                Tự nhận biết ảnh món ăn thật, bảng Nutrition Facts hoặc ảnh mặt cân để ghi cân nặng.
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              disabled={analyzing || saving}
              onPress={() => void pickImage("camera")}
              style={({ pressed }) => [
                {
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  borderRadius: 16,
                  backgroundColor: colors.brand,
                  paddingVertical: 16,
                  paddingHorizontal: 12,
                  opacity: analyzing || saving ? 0.6 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons name="camera" size={24} color="#ffffff" />
              <Text style={{ color: "#ffffff", fontWeight: "700", fontSize: 14 }}>Chụp hình</Text>
              <Text style={{ color: "#c0d6c7", fontSize: 11 }}>Món · Nhãn · Cân</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={analyzing || saving}
              onPress={() => void pickImage("library")}
              style={({ pressed }) => [
                {
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: scanPalette.calo,
                  backgroundColor: "#f7f4ff",
                  paddingVertical: 16,
                  paddingHorizontal: 12,
                  opacity: analyzing || saving ? 0.6 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons name="images" size={24} color={scanPalette.calo} />
              <Text style={{ color: scanPalette.calo, fontWeight: "700", fontSize: 14 }}>Tải ảnh lên</Text>
              <Text style={{ color: colors.muted, fontSize: 11 }}>Từ thư viện</Text>
            </Pressable>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { fontSize: 12 }]}>Ghi chú thêm cho AI (tùy chọn)</Text>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Vd: Sữa đậu nành ít đường hoặc 1 bát phở bò…"
                placeholderTextColor={scanPalette.subtle}
                maxLength={160}
                editable={!analyzing && !saving}
                style={[styles.input, { flex: 1, paddingVertical: 8, fontSize: 14 }]}
              />
              {image ? (
                <SmallButton
                  title="Quét lại"
                  disabled={analyzing || saving}
                  onPress={() => void runAnalysis(image, caption)}
                />
              ) : null}
            </View>
          </View>
        </View>

        {/* Ảnh đã chọn */}
        {image ? (
          <View style={styles.card}>
            <Image
              source={{ uri: image.uri }}
              style={{ width: "100%", height: 220, borderRadius: 14, backgroundColor: scanPalette.surfaceMuted }}
              resizeMode="cover"
            />
            {analyzing ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 8 }}>
                <ActivityIndicator color={colors.brand} />
                <Text style={{ fontWeight: "600", color: colors.text }}>
                  Đang phân loại ảnh &amp; trích xuất dinh dưỡng…
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {error ? <Notice kind="error">{error}</Notice> : null}

        {/* Kết quả nhận diện */}
        {result ? (
          <View style={styles.card}>
            {/* Huy hiệu cho biết AI phân loại ảnh thuộc dạng nào */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {result.photo_type === "weight_scale" ? (
                <Badge text="⚖️ Nhận diện: Ảnh mặt cân" bg="#e8f6fb" fg={scanPalette.carb} />
              ) : result.photo_type === "nutrition_label" ? (
                <Badge text="🏷️ Nhận diện: Bảng Nutrition Facts" bg="#f2eeff" fg={scanPalette.calo} />
              ) : result.photo_type === "dish" ? (
                <Badge text="🍽️ Nhận diện: Ảnh món ăn" bg={scanPalette.brandSoft} fg={colors.brand} />
              ) : (
                <Badge text="Không phải đồ ăn / nhãn / cân" bg={colors.warnBg} fg={colors.warnText} />
              )}
            </View>

            {result.disclaimer ? <Notice kind="warn">{result.disclaimer}</Notice> : null}
            {result.notes ? <Text style={[styles.muted, { fontSize: 13 }]}>{result.notes}</Text> : null}

            {/* Nếu là weight_scale: Cập nhật cân nặng trực tiếp */}
            {result.photo_type === "weight_scale" && result.scale_reading ? (
              <View style={{ gap: 12 }}>
                {result.scale_reading.unit === "lb" ? (
                  <Notice kind="info">
                    Trên cân đang hiện {result.scale_reading.raw_value} lb — đã tự quy đổi sang{" "}
                    {result.scale_reading.weight_kg} kg.
                  </Notice>
                ) : null}
                <View style={styles.field}>
                  <Text style={styles.label}>
                    Cân nặng đọc được (kg) · Ngày {fullDate(targetDate)}
                  </Text>
                  <TextInput
                    value={scaleWeightText}
                    onChangeText={setScaleWeightText}
                    keyboardType="decimal-pad"
                    editable={!saving}
                    style={[styles.input, { fontSize: 20, fontWeight: "700", color: colors.brand }]}
                  />
                  {scaleWeightText.trim() !== "" && !scaleWeightOk ? (
                    <Text style={{ fontSize: 12, color: colors.errorText }}>{WEIGHT_ERROR}</Text>
                  ) : null}
                </View>
                <Button
                  title={saving ? "Đang cập nhật…" : `Cập nhật cân nặng (${fullDate(targetDate)})`}
                  loading={saving}
                  disabled={!scaleWeightOk}
                  onPress={() => void handleSaveScale()}
                />
              </View>
            ) : result.photo_type === "non_food" ? (
              <Notice kind="info">
                Vui lòng chụp rõ món ăn, bảng Nutrition Facts hoặc màn hình cái cân, hoặc chọn trực tiếp từ danh sách bên
                dưới.
              </Notice>
            ) : (
              <>
                {/* Chọn bữa */}
                <View style={{ gap: 6 }}>
                  <Text style={[styles.label, { fontSize: 13 }]}>Lưu vào bữa</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {MEAL_TYPES.map((m) => {
                      const active = mealType === m.value;
                      return (
                        <Pressable
                          key={m.value}
                          onPress={() => setMealType(m.value)}
                          style={{
                            borderRadius: 999,
                            borderWidth: 1,
                            borderColor: active ? colors.brand : scanPalette.line,
                            backgroundColor: active ? colors.brand : scanPalette.canvas,
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: "700", color: active ? "#ffffff" : colors.text }}>
                            {m.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* LUỒNG 1: Bảng Nutrition Facts */}
                {result.photo_type === "nutrition_label" && labelForm && baseLabel ? (
                  <View style={{ gap: 12 }}>
                    <View
                      style={{
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: "#dcd2fc",
                        backgroundColor: "#f7f4ff",
                        padding: 12,
                        gap: 8,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "700", color: scanPalette.calo }}>
                        Khẩu phần gốc đọc từ nhãn: {servingLabel(baseLabel)}
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        {[0.5, 1, 1.5, 2].map((mult) => (
                          <Pressable
                            key={mult}
                            onPress={() => applyLabelMultiplier(mult)}
                            style={{
                              borderRadius: 999,
                              borderWidth: 1,
                              borderColor: scanPalette.calo,
                              backgroundColor: scanPalette.pureWhite,
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: "700", color: scanPalette.calo }}>
                              ×{mult} ({Math.round(baseLabel.serving_grams * mult)}g)
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>

                    <View style={styles.field}>
                      <Text style={styles.label}>Tên sản phẩm *</Text>
                      <TextInput
                        value={labelForm.productName}
                        onChangeText={(v) => setLabelForm({ ...labelForm, productName: v })}
                        placeholder="Tên thực phẩm trên bao bì"
                        maxLength={255}
                        editable={!saving}
                        style={styles.input}
                      />
                    </View>

                    <View style={styles.field}>
                      {/* Đơn vị luôn "g": màn này gửi unit "g" lên /meals/from-label */}
                      <Text style={styles.label}>Lượng ăn (g) *</Text>
                      <TextInput
                        value={labelForm.gramsText}
                        onChangeText={handleLabelGramsChange}
                        keyboardType="decimal-pad"
                        editable={!saving}
                        style={styles.input}
                      />
                    </View>

                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={[styles.label, { fontSize: 12, color: scanPalette.calo }]}>Calo (kcal)</Text>
                        <TextInput
                          value={labelForm.kcalText}
                          onChangeText={(v) => setLabelForm({ ...labelForm, kcalText: v })}
                          keyboardType="decimal-pad"
                          placeholder="—"
                          editable={!saving}
                          style={styles.input}
                        />
                      </View>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={[styles.label, { fontSize: 12, color: scanPalette.protein }]}>Đạm (g)</Text>
                        <TextInput
                          value={labelForm.proteinText}
                          onChangeText={(v) => setLabelForm({ ...labelForm, proteinText: v })}
                          keyboardType="decimal-pad"
                          placeholder="—"
                          editable={!saving}
                          style={styles.input}
                        />
                      </View>
                    </View>

                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={[styles.label, { fontSize: 12, color: scanPalette.fat }]}>Béo (g)</Text>
                        <TextInput
                          value={labelForm.fatText}
                          onChangeText={(v) => setLabelForm({ ...labelForm, fatText: v })}
                          keyboardType="decimal-pad"
                          placeholder="—"
                          editable={!saving}
                          style={styles.input}
                        />
                      </View>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={[styles.label, { fontSize: 12, color: scanPalette.carb }]}>Carb (g)</Text>
                        <TextInput
                          value={labelForm.carbText}
                          onChangeText={(v) => setLabelForm({ ...labelForm, carbText: v })}
                          keyboardType="decimal-pad"
                          placeholder="—"
                          editable={!saving}
                          style={styles.input}
                        />
                      </View>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={[styles.label, { fontSize: 12 }]}>Xơ (g)</Text>
                        <TextInput
                          value={labelForm.fiberText}
                          onChangeText={(v) => setLabelForm({ ...labelForm, fiberText: v })}
                          keyboardType="decimal-pad"
                          placeholder="—"
                          editable={!saving}
                          style={styles.input}
                        />
                      </View>
                    </View>

                    {(() => {
                      const preview = smartLabelPreview(labelForm);
                      return (
                        <View style={[styles.card, { gap: 4, backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" }]}>
                          {preview ? (
                            <Text style={[styles.text, { color: colors.text }]}>
                              Xem trước ({labelForm.gramsText} g):{" "}
                              <Text style={{ fontWeight: "700" }}>{formatValue(preview.energy_kcal, "kcal")}</Text> · đạm{" "}
                              {formatValue(preview.protein_g, "g")} · béo {formatValue(preview.fat_g, "g")} · carb{" "}
                              {formatValue(preview.carb_g, "g")} · xơ {formatValue(preview.fiber_g, "g")}
                            </Text>
                          ) : (
                            <Text style={styles.muted}>Điền đủ số liệu và lượng ăn để xem trước.</Text>
                          )}
                          <Text style={styles.muted}>Chỉ để xem; hệ thống tự tính lại khi lưu.</Text>
                        </View>
                      );
                    })()}

                    <Button
                      title={saving ? "Đang lưu…" : "Lưu sản phẩm từ nhãn vào nhật ký"}
                      loading={saving}
                      disabled={!canSaveLabel}
                      onPress={() => void handleSaveLabel()}
                    />
                  </View>
                ) : null}

                {/* LUỒNG 2: Món ăn đối chiếu từ điển */}
                {result.photo_type === "dish" ? (
                  <>
                    {items.length === 0 ? (
                      <Text style={styles.muted}>
                        Không nhận diện được món ăn rõ ràng trong ảnh. Bạn thử chụp gần hơn hoặc tìm thủ công nhé.
                      </Text>
                    ) : (
                      <View style={{ gap: 10 }}>
                        {items.map((it, idx) => {
                          const g = parseGrams(it.gramsText);
                          return (
                            <View
                              key={`${it.query_vi}-${idx}`}
                              style={{
                                borderRadius: 14,
                                borderWidth: 1,
                                borderColor: it.selected ? scanPalette.brandMid : scanPalette.line,
                                backgroundColor: scanPalette.canvas,
                                padding: 12,
                                gap: 8,
                              }}
                            >
                              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                                {it.matched && it.food_id !== null ? (
                                  <Pressable
                                    accessibilityRole="checkbox"
                                    accessibilityState={{ checked: it.selected }}
                                    onPress={() => toggleItem(idx)}
                                    hitSlop={8}
                                    style={{ paddingTop: 2 }}
                                  >
                                    <Ionicons
                                      name={it.selected ? "checkbox" : "square-outline"}
                                      size={22}
                                      color={it.selected ? colors.brand : colors.muted}
                                    />
                                  </Pressable>
                                ) : (
                                  <Ionicons
                                    name="alert-circle-outline"
                                    size={20}
                                    color={colors.over}
                                    style={{ paddingTop: 2 }}
                                  />
                                )}

                                <View style={{ flex: 1, gap: 3 }}>
                                  <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>
                                    {it.food_name_vi || it.display_name}
                                  </Text>
                                  {it.food_name_vi && it.display_name !== it.food_name_vi ? (
                                    <Text style={{ fontSize: 12, color: colors.muted }}>Từ ảnh: {it.display_name}</Text>
                                  ) : null}

                                  {it.matched ? (
                                    <Text style={{ fontSize: 12, color: scanPalette.calo, fontWeight: "700" }}>
                                      ~{scaleItemValue(it.energy_kcal, it.grams, g)} kcal · Đạm{" "}
                                      {scaleItemValue(it.protein_g, it.grams, g)}g · Béo{" "}
                                      {scaleItemValue(it.fat_g, it.grams, g)}g · Carb{" "}
                                      {scaleItemValue(it.carb_g, it.grams, g)}g
                                    </Text>
                                  ) : (
                                    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
                                      <Badge text="Chưa khớp từ điển" bg={colors.warnBg} fg={colors.warnText} />
                                      <SmallButton
                                        title="Tìm thủ công ›"
                                        onPress={() =>
                                          router.replace({ pathname: "/add-meal", params: { date: todayVN(), meal: mealType } })
                                        }
                                      />
                                    </View>
                                  )}
                                </View>
                              </View>

                              {it.matched ? (
                                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 32 }}>
                                  <Text style={{ fontSize: 12, color: colors.muted }}>Khối lượng:</Text>
                                  <TextInput
                                    value={it.gramsText}
                                    onChangeText={(val) => updateGrams(idx, val)}
                                    keyboardType="decimal-pad"
                                    editable={!saving}
                                    style={[styles.input, { width: 88, paddingVertical: 5, fontSize: 14 }]}
                                  />
                                  <Text style={{ fontSize: 12, color: colors.muted }}>gam</Text>
                                </View>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    )}

                    {validSelected.length > 0 ? (
                      <Button
                        title={saving ? "Đang lưu…" : `Lưu ${validSelected.length} món vào nhật ký`}
                        loading={saving}
                        onPress={() => void handleSaveDish()}
                      />
                    ) : null}
                  </>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {/* Khối Tìm & Danh sách đồ/thức ăn ngay bên dưới để không phải chuyển trang */}
        {!analyzing && !result ? (
          <View style={styles.card}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 12,
                  backgroundColor: "#fdf3e7",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="list-outline" size={18} color={scanPalette.fat} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  {selectedFood ? "Nhập số gam & bữa" : "Hoặc tìm & chọn từ danh sách đồ ăn"}
                </Text>
                <Text style={[styles.muted, { fontSize: 12 }]}>
                  {selectedFood
                    ? "Số liệu chuẩn từ từ điển thực phẩm FitAI"
                    : "Gõ từ khoá hoặc chọn nhóm thực phẩm ngay bên dưới"}
                </Text>
              </View>
            </View>

            {selectedFood ? (
              <AddMealDetails
                item={selectedFood}
                date={targetDate}
                initialMealType={mealType}
                onChangeFood={() => setSelectedFood(null)}
                onSaved={finishAndReturn}
              />
            ) : (
              <FoodSearch onSelect={setSelectedFood} />
            )}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
