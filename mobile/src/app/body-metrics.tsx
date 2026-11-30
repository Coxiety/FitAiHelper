/**
 * Số đo cơ thể (bản native của frontend/src/components/dashboard/BodyMetricsPanel.tsx): form ghi cân nặng
 * (vòng eo tuỳ chọn) theo ngày — ghi lại cùng ngày là cập nhật — và 10 lần đo gần nhất trong 90 ngày, có sửa / xoá.
 * Không cập nhật trước khi server trả lời; khoá nút khi đang ghi; sau mọi lần ghi (kể cả lỗi) tải lại danh sách
 * trước khi mở khoá. Không ghi log số đo.
 */
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { friendlyError } from "@/api/client";
import { mealsApi } from "@/api/meals";
import { bodyMetricsApi } from "@/api/progress";
import { todayVN } from "@/api/types/meals";
import { MAX_WAIST_CM, MAX_WEIGHT_KG, MIN_WAIST_CM, MIN_WEIGHT_KG, formatNumber, type BodyMetric } from "@/api/types/progress";
import { LoaderCard } from "@/components/overview/cards";
import { Button, colors, Field, Notice, SmallButton, styles } from "@/components/ui";
import { buildUpsert, waistValid, weightValid, WAIST_ERROR, WEIGHT_ERROR } from "@/lib/bodyMetrics";
import { addDays, fullDate, weekdayVN } from "@/lib/dates";
import { useLoader } from "@/lib/useLoader";
import { useScreenReload } from "@/lib/useScreenReload";
import { SYNC_FAILED, useWriteAction } from "@/lib/useWriteAction";

const RECENT_COUNT = 10;

function measureText(m: BodyMetric): string {
  return `${formatNumber(m.weight_kg)} kg${m.waist_cm !== null ? `, vòng eo ${formatNumber(m.waist_cm)} cm` : ""}`;
}

export default function BodyMetricsScreen() {
  const list = useLoader(() => bodyMetricsApi.list(), "Không tải được các lần đo. Vui lòng thử lại sau.");
  const write = useWriteAction(list.reload, friendlyError);
  const { synced } = write;
  const reloadAll = useCallback(async () => synced(await list.reload()), [list.reload, synced]);
  const { refreshing, onRefresh } = useScreenReload(reloadAll);

  const [editing, setEditing] = useState<BodyMetric | null>(null);
  const [day, setDay] = useState(() => todayVN());
  const [weightText, setWeightText] = useState("");
  const [waistText, setWaistText] = useState("");
  const [scanningScale, setScanningScale] = useState(false);
  const [scaleNotice, setScaleNotice] = useState("");

  const scanScalePhoto = async (source: "camera" | "library") => {
    setScaleNotice("");
    try {
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Cần quyền Camera", "Vui lòng cấp quyền máy ảnh để chụp ảnh cái cân.");
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Cần quyền Thư viện ảnh", "Vui lòng cấp quyền truy cập ảnh để chọn ảnh cái cân.");
          return;
        }
      }
      const picked =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setScanningScale(true);
      const res = await mealsApi.analyzePhoto(
        asset.uri,
        asset.mimeType || "image/jpeg",
        asset.fileName || `scale_${Date.now()}.jpg`,
      );
      if (res.photo_type === "weight_scale" && res.scale_reading) {
        const formatted = String(res.scale_reading.weight_kg).replace(".", ",");
        setWeightText(formatted);
        setScaleNotice(
          res.scale_reading.unit === "lb"
            ? `Đã đọc ${res.scale_reading.raw_value} lb (quy đổi ${formatted} kg) — kiểm tra lại rồi bấm Ghi số đo.`
            : `Đã đọc từ ảnh cái cân: ${formatted} kg — kiểm tra lại rồi bấm Ghi số đo.`,
        );
      } else {
        setScaleNotice("Không thấy số cân rõ trên ảnh. Bạn thử chụp gần màn hình cái cân hoặc nhập tay.");
      }
    } catch (err) {
      setScaleNotice(friendlyError(err, "Không phân tích được ảnh cái cân lúc này."));
    } finally {
      setScanningScale(false);
    }
  };

  const today = todayVN();
  const items = list.data?.items ?? [];
  const existingForDay = items.find((m) => m.measured_on === day);
  const weightOk = weightValid(weightText);
  const waistOk = waistValid(waistText);
  const locked = write.busy || write.needsSync;

  const reset = () => {
    setEditing(null);
    setDay(todayVN());
    setWeightText("");
    setWaistText("");
  };

  const startEdit = (m: BodyMetric) => {
    setEditing(m);
    setDay(m.measured_on);
    setWeightText(String(m.weight_kg).replace(".", ","));
    setWaistText(m.waist_cm === null ? "" : String(m.waist_cm).replace(".", ","));
  };

  const submit = async () => {
    if (!weightOk || !waistOk || locked) return;
    const ok = await write.run(
      () => bodyMetricsApi.upsert(buildUpsert(day, weightText, waistText, editing !== null)),
      "Không lưu được số đo. Vui lòng thử lại.",
    );
    if (ok) reset();
  };

  const askDelete = (m: BodyMetric) =>
    Alert.alert("Xoá lần đo này?", `${fullDate(m.measured_on)}: ${measureText(m)}`, [
      { text: "Không", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: () =>
          void write.run(() => bodyMetricsApi.remove(m.id), "Không xoá được. Vui lòng thử lại.").then((ok) => {
            if (ok && editing?.id === m.id) reset();
          }),
      },
    ]);

  const recent = [...items].reverse().slice(0, RECENT_COUNT);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        style={{ backgroundColor: colors.bg }}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
      >
        <View style={[styles.card, { gap: 10 }]}>
          <Text style={styles.title}>{editing ? "Sửa lần đo" : "Ghi số đo"}</Text>

          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Ngày đo</Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <SmallButton
                title="‹"
                accessibilityLabel="Ngày trước"
                onPress={() => setDay(addDays(day, -1))}
                disabled={editing !== null || locked}
              />
              <Text style={[styles.text, { fontWeight: "600" }]}>
                {day === today ? "Hôm nay" : weekdayVN(day)}, {fullDate(day)}
              </Text>
              <SmallButton
                title="›"
                accessibilityLabel="Ngày sau"
                onPress={() => setDay(addDays(day, 1))}
                disabled={editing !== null || locked || day >= today}
              />
            </View>
            {!editing && day !== today ? (
              <SmallButton title="Về hôm nay" onPress={() => setDay(today)} disabled={locked} />
            ) : null}
          </View>

          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              disabled={locked || scanningScale}
              onPress={() => void scanScalePhoto("camera")}
              style={({ pressed }) => [
                {
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.carb,
                  backgroundColor: "#e8f6fb",
                  paddingVertical: 10,
                  opacity: locked || scanningScale ? 0.6 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons name="camera-outline" size={16} color={colors.carb} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.carb }}>Chụp ảnh cân</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={locked || scanningScale}
              onPress={() => void scanScalePhoto("library")}
              style={({ pressed }) => [
                {
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.canvas,
                  paddingVertical: 10,
                  opacity: locked || scanningScale ? 0.6 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons name="images-outline" size={16} color={colors.text} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Chọn ảnh cân</Text>
            </Pressable>
          </View>

          {scanningScale ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ActivityIndicator size="small" color={colors.carb} />
              <Text style={styles.muted}>Đang đọc số trên mặt cân…</Text>
            </View>
          ) : null}
          {scaleNotice ? <Notice kind="info">{scaleNotice}</Notice> : null}

          <Field
            label="Cân nặng (kg)"
            value={weightText}
            onChangeText={setWeightText}
            keyboardType="decimal-pad"
            placeholder={`${MIN_WEIGHT_KG}–${MAX_WEIGHT_KG}`}
            editable={!locked}
          />
          {weightText.trim() !== "" && !weightOk ? <Text style={errorText}>{WEIGHT_ERROR}</Text> : null}
          <Field
            label="Vòng eo (cm, tuỳ chọn)"
            value={waistText}
            onChangeText={setWaistText}
            keyboardType="decimal-pad"
            placeholder={`${MIN_WAIST_CM}–${MAX_WAIST_CM}`}
            editable={!locked}
          />
          {!waistOk ? <Text style={errorText}>{WAIST_ERROR}</Text> : null}

          {!editing && existingForDay ? (
            <Text style={styles.muted}>
              Ngày {fullDate(day)} đã có số đo ({formatNumber(existingForDay.weight_kg)} kg); ghi lại sẽ cập nhật bản ghi
              này.
            </Text>
          ) : null}
          {editing ? <Text style={styles.muted}>Để trống vòng eo khi sửa sẽ xoá vòng eo của ngày này.</Text> : null}

          <Button
            title={editing ? "Lưu thay đổi" : "Ghi số đo"}
            onPress={() => void submit()}
            loading={write.busy}
            disabled={!weightOk || !waistOk || write.needsSync || list.data === null}
          />
          {editing ? <Button title="Huỷ" variant="secondary" onPress={reset} disabled={write.busy} /> : null}
          {write.error ? <Notice kind="error">{write.error}</Notice> : null}
          {write.needsSync ? (
            <View style={{ gap: 4 }}>
              <Text style={styles.muted}>{SYNC_FAILED}</Text>
              <SmallButton title="Tải lại" onPress={() => void write.resync()} disabled={write.busy} />
            </View>
          ) : null}
        </View>

        <LoaderCard title="Các lần đo gần nhất" loader={list}>
          {() =>
            recent.length === 0 ? (
              <Text style={styles.muted}>Chưa có lần đo nào trong 90 ngày gần nhất.</Text>
            ) : (
              <View>
                {recent.map((m) => (
                  <View
                    key={m.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      paddingVertical: 8,
                      borderTopWidth: 1,
                      borderTopColor: "#f3f4f6",
                      backgroundColor: editing?.id === m.id ? "#f0fdf4" : undefined,
                    }}
                  >
                    <Text style={[styles.text, { flex: 1 }]}>
                      <Text style={{ fontWeight: "600" }}>{fullDate(m.measured_on)}</Text>: {measureText(m)}
                    </Text>
                    <SmallButton title="Sửa" onPress={() => startEdit(m)} disabled={locked} accessibilityLabel={`Sửa lần đo ${fullDate(m.measured_on)}`} />
                    <SmallButton title="Xoá" tone="danger" onPress={() => askDelete(m)} disabled={locked} accessibilityLabel={`Xoá lần đo ${fullDate(m.measured_on)}`} />
                  </View>
                ))}
              </View>
            )
          }
        </LoaderCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const errorText = { color: colors.errorText, fontSize: 13 };
