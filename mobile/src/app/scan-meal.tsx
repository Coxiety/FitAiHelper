/**
 * Màn chụp ảnh / tải ảnh món ăn từ nút + (dao & nĩa) ở giữa thanh điều hướng:
 *   1. Chụp bằng Camera hoặc chọn ảnh từ Thư viện (expo-image-picker)
 *   2. Gửi lên POST /meals/analyze-photo (FitAI Vision + bảng thực phẩm chuẩn)
 *   3. Xem lại danh sách món, chỉnh số gam, chọn bữa và lưu hàng loạt vào nhật ký hôm nay.
 */
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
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
import { mealsApi } from "@/api/meals";
import {
  MEAL_TYPES,
  todayVN,
  type AnalyzeMealPhotoResult,
  type DetectedFoodItem,
  type MealType,
} from "@/api/types/meals";
import { Badge, Button, colors, Notice, SmallButton, styles } from "@/components/ui";
import { parseGrams } from "@/lib/grams";

interface EditableDetected extends DetectedFoodItem {
  selected: boolean;
  gramsText: string;
}

function scaleItemValue(baseVal: number | null, origGrams: number, nextGrams: number | null): string {
  if (baseVal === null || origGrams <= 0 || nextGrams === null) return "—";
  const scaled = (baseVal * nextGrams) / origGrams;
  return scaled.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
}

export default function ScanMealScreen() {
  const [image, setImage] = useState<{ uri: string; mimeType: string; fileName: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalyzeMealPhotoResult | null>(null);
  const [items, setItems] = useState<EditableDetected[]>([]);
  const [mealType, setMealType] = useState<MealType>("trua");

  const runAnalysis = async (asset: { uri: string; mimeType: string; fileName: string }, note: string) => {
    setAnalyzing(true);
    setError("");
    setResult(null);
    setItems([]);
    try {
      const res = await mealsApi.analyzePhoto(asset.uri, asset.mimeType, asset.fileName, note);
      setResult(res);
      setMealType(res.meal_type);
      setItems(
        res.items.map((it) => ({
          ...it,
          selected: it.matched && it.food_id !== null,
          gramsText: String(Math.round(it.grams)),
        })),
      );
    } catch (err) {
      setError(friendlyError(err, "Không thể nhận diện món ăn từ ảnh này. Vui lòng thử lại."));
    } finally {
      setAnalyzing(false);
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

  const toggleItem = (idx: number) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, selected: !it.selected } : it)));
  };

  const updateGrams = (idx: number, val: string) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, gramsText: val } : it)));
  };

  const validSelected = items.filter((it) => it.selected && it.food_id !== null && parseGrams(it.gramsText) !== null);

  const handleSave = async () => {
    if (validSelected.length === 0 || saving) return;
    setSaving(true);
    setError("");
    const eatenOn = todayVN();
    try {
      await Promise.all(
        validSelected.map((it) =>
          mealsApi.create({
            food_id: it.food_id!,
            grams: parseGrams(it.gramsText)!,
            meal_type: mealType,
            eaten_on: eatenOn,
          }),
        ),
      );
      Alert.alert("Đã lưu bữa ăn", `Đã ghi ${validSelected.length} món vào nhật ký hôm nay.`, [
        {
          text: "Xem nhật ký",
          onPress: () => router.replace("/meals"),
        },
      ]);
    } catch (err) {
      setError(friendlyError(err, "Không lưu được bữa ăn. Vui lòng thử lại."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        {/* Hai nút lớn: Chụp ảnh hoặc Tải ảnh từ thư viện */}
        <View style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                backgroundColor: colors.brandSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="restaurant" size={18} color={colors.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Ghi bữa ăn bằng hình ảnh</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>
                Chụp trực tiếp hoặc đăng tải ảnh đồ ăn để FitAI nhận diện &amp; tính calo chuẩn từ từ điển.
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
              <Text style={{ color: "#c0d6c7", fontSize: 11 }}>Mở máy ảnh</Text>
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
                  borderColor: colors.calo,
                  backgroundColor: "#f7f4ff",
                  paddingVertical: 16,
                  paddingHorizontal: 12,
                  opacity: analyzing || saving ? 0.6 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons name="images" size={24} color={colors.calo} />
              <Text style={{ color: colors.calo, fontWeight: "700", fontSize: 14 }}>Tải ảnh lên</Text>
              <Text style={{ color: colors.muted, fontSize: 11 }}>Từ thư viện</Text>
            </Pressable>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { fontSize: 12 }]}>Ghi chú thêm cho AI (tùy chọn)</Text>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Vd: 1 bát cơm tấm sườn bì, ít mỡ…"
                placeholderTextColor={colors.subtle}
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

          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace({ pathname: "/add-meal", params: { date: todayVN() } })}
            style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 2 }}
          >
            <Ionicons name="search-outline" size={14} color={colors.brand} />
            <Text style={{ color: colors.brand, fontSize: 13, fontWeight: "700" }}>
              Hoặc tìm &amp; nhập món thủ công →
            </Text>
          </Pressable>
        </View>

        {/* Ảnh đã chọn */}
        {image ? (
          <View style={styles.card}>
            <Image
              source={{ uri: image.uri }}
              style={{ width: "100%", height: 220, borderRadius: 14, backgroundColor: colors.surfaceMuted }}
              resizeMode="cover"
            />
            {analyzing ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 8 }}>
                <ActivityIndicator color={colors.brand} />
                <Text style={{ fontWeight: "600", color: colors.text }}>Đang nhận diện món ăn bằng FitAI Vision…</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {error ? <Notice kind="error">{error}</Notice> : null}

        {/* Kết quả nhận diện */}
        {result ? (
          <View style={styles.card}>
            <Notice kind="warn">{result.disclaimer}</Notice>
            {result.notes ? <Text style={[styles.muted, { fontSize: 13 }]}>{result.notes}</Text> : null}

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
                        borderColor: active ? colors.brand : colors.line,
                        backgroundColor: active ? colors.brand : colors.canvas,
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

            {items.length === 0 ? (
              <Text style={styles.muted}>
                Không nhận diện được món ăn rõ ràng trong ảnh. Bạn thử chụp gần hơn hoặc dùng nút “Tìm &amp; nhập món
                thủ công” nhé.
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
                        borderColor: it.selected ? colors.brandMid : colors.line,
                        backgroundColor: colors.canvas,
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
                          <Ionicons name="alert-circle-outline" size={20} color={colors.over} style={{ paddingTop: 2 }} />
                        )}

                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>
                            {it.food_name_vi || it.display_name}
                          </Text>
                          {it.food_name_vi && it.display_name !== it.food_name_vi ? (
                            <Text style={{ fontSize: 12, color: colors.muted }}>Từ ảnh: {it.display_name}</Text>
                          ) : null}

                          {it.matched ? (
                            <Text style={{ fontSize: 12, color: colors.calo, fontWeight: "700" }}>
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
                                onPress={() => router.replace({ pathname: "/add-meal", params: { date: todayVN(), meal: mealType } })}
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
                onPress={() => void handleSave()}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
