/**
 * Nhật ký buổi tập tự do trong tuần hiện tại + Modal ghi nhanh (bản native của WorkoutLogsSection & WorkoutLogModal).
 */
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError } from "@/api/client";
import { extraPalette, trainingExtrasApi } from "@/api/training-extras";
import {
  MUSCLE_GROUP_LABELS,
  WORKOUT_CATEGORY_LABELS,
  WORKOUT_INTENSITY_LABELS,
  friendlyTrainingError,
  type MuscleGroupCode,
  type WorkoutLogCategory,
  type WorkoutLogIntensity,
  type WorkoutLogItem,
} from "@/api/training-extras";
import { MuscleBodyMap } from "@/components/training/MuscleBodyMap";
import { Badge, Button, colors, styles } from "@/components/ui";
import { fullDate } from "@/lib/dates";

const PRESETS: { label: string; category: WorkoutLogCategory; minutes: number }[] = [
  { label: "Chạy bộ", category: "cardio", minutes: 30 },
  { label: "Tập tạ / Gym", category: "strength", minutes: 45 },
  { label: "Đạp xe", category: "cardio", minutes: 35 },
  { label: "Đi bộ nhanh", category: "cardio", minutes: 30 },
  { label: "Yoga / Giãn cơ", category: "mobility", minutes: 25 },
  { label: "Cầu lông / Bóng đá", category: "sport", minutes: 60 },
];

const INTENSITIES: WorkoutLogIntensity[] = ["light", "moderate", "vigorous"];
const CATEGORIES = Object.keys(WORKOUT_CATEGORY_LABELS) as WorkoutLogCategory[];

const INTENSITY_BADGE: Record<WorkoutLogIntensity, { bg: string; fg: string }> = {
  light: { bg: "#f3f4f6", fg: "#374151" },
  moderate: { bg: "#e8f8f0", fg: "#1b4332" },
  vigorous: { bg: "#fef3c7", fg: "#92400e" },
};

function WorkoutLogModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (item: WorkoutLogItem) => void;
}) {
  const [activityName, setActivityName] = useState("");
  const [durationMin, setDurationMin] = useState("30");
  const [category, setCategory] = useState<WorkoutLogCategory>("cardio");
  const [intensity, setIntensity] = useState<WorkoutLogIntensity>("moderate");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setActivityName(p.label);
    setCategory(p.category);
    setDurationMin(String(p.minutes));
    setError("");
  };

  const handleSubmit = async () => {
    const trimmed = activityName.trim();
    const mins = Number(durationMin);
    if (!trimmed) {
      setError("Vui lòng nhập tên hoạt động tập luyện.");
      return;
    }
    if (!Number.isInteger(mins) || mins < 1 || mins > 600) {
      setError("Thời lượng tập phải là số nguyên từ 1 đến 600 phút.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await trainingExtrasApi.createWorkout({
        activity_name: trimmed,
        duration_min: mins,
        category,
        intensity,
        notes: notes.trim() || undefined,
      });
      setActivityName("");
      setDurationMin("30");
      setNotes("");
      onSaved(created);
      onClose();
    } catch (err) {
      setError(friendlyTrainingError(err, "Không lưu được buổi tập. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" }}
      >
        <View
          style={{
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            backgroundColor: colors.white,
            padding: 20,
            maxHeight: "90%",
          }}
        >
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>Ghi buổi tập hôm nay</Text>
              <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.muted, { fontSize: 12, fontWeight: "700" }]}>Chọn nhanh</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {PRESETS.map((p) => {
                  const active = activityName === p.label;
                  return (
                    <Pressable
                      key={p.label}
                      onPress={() => applyPreset(p)}
                      style={{
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? colors.brand : extraPalette.line,
                        backgroundColor: active ? extraPalette.brandSoft : extraPalette.canvas,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: active ? "700" : "500", color: active ? colors.brand : colors.text }}>
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Hoạt động tập luyện *</Text>
              <TextInput
                value={activityName}
                onChangeText={setActivityName}
                placeholder="Ví dụ: Chạy bộ công viên, Tập thân trên…"
                placeholderTextColor={extraPalette.subtle}
                maxLength={120}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Thời lượng (phút) *</Text>
              <TextInput
                value={durationMin}
                onChangeText={setDurationMin}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Nhóm bài tập</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {CATEGORIES.map((c) => {
                  const on = category === c;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => setCategory(c)}
                      style={{
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: on ? colors.brand : extraPalette.line,
                        backgroundColor: on ? extraPalette.brandSoft : extraPalette.canvas,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: on ? "700" : "500", color: on ? colors.brand : colors.text }}>
                        {WORKOUT_CATEGORY_LABELS[c]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Cường độ</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {INTENSITIES.map((item) => {
                  const on = intensity === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setIntensity(item)}
                      style={{
                        flex: 1,
                        alignItems: "center",
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: on ? colors.brand : extraPalette.line,
                        backgroundColor: on ? colors.brand : extraPalette.canvas,
                        paddingVertical: 8,
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: "700", color: on ? "#ffffff" : colors.text }}>
                        {WORKOUT_INTENSITY_LABELS[item]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Ghi chú (tùy chọn)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Ví dụ: 5km pace 6:30, hoặc 4 hiệp squat"
                placeholderTextColor={extraPalette.subtle}
                maxLength={300}
                style={styles.input}
              />
            </View>

            {error ? <Text style={{ fontSize: 13, color: colors.errorText }}>{error}</Text> : null}

            <View style={{ flexDirection: "row", gap: 10, paddingTop: 4 }}>
              <View style={{ flex: 1 }}>
                <Button title="Huỷ" variant="secondary" disabled={busy} onPress={onClose} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Lưu buổi tập" loading={busy} onPress={() => void handleSubmit()} />
              </View>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function WorkoutLogsSection({
  refreshKey = 0,
  onUnauthorized,
}: {
  refreshKey?: number;
  onUnauthorized: () => void;
}) {
  const [items, setItems] = useState<WorkoutLogItem[] | null>(null);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedMapId, setExpandedMapId] = useState<string | null>(null);

  const loadLogs = useCallback(() => {
    trainingExtrasApi
      .listWorkouts()
      .then((res) => {
        setItems(res.items);
        setRange({ start: res.start_date, end: res.end_date });
        setError("");
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError("Không tải được nhật ký buổi tập.");
      });
  }, [onUnauthorized]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, refreshKey]);

  const handleDelete = (item: WorkoutLogItem) => {
    Alert.alert("Xoá buổi tập?", `${item.activity_name} (${item.duration_min} phút)`, [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: () => {
          setDeletingId(item.id);
          setError("");
          trainingExtrasApi
            .deleteWorkout(item.id)
            .then(() => setItems((prev) => (prev ? prev.filter((x) => x.id !== item.id) : prev)))
            .catch((err) => setError(friendlyTrainingError(err, "Không xoá được buổi tập.")))
            .finally(() => setDeletingId(null));
        },
      },
    ]);
  };

  const totalMinutes = items?.reduce((sum, x) => sum + x.duration_min, 0) ?? 0;

  return (
    <View style={styles.card}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: extraPalette.line,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 12,
              backgroundColor: extraPalette.brandSoft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="journal-outline" size={18} color={colors.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Nhật ký buổi tập tuần này</Text>
            {range ? (
              <Text style={[styles.muted, { fontSize: 12 }]}>
                {fullDate(range.start)} – {fullDate(range.end)}
                {items && items.length > 0 ? ` · ${items.length} buổi · ${totalMinutes} phút` : ""}
              </Text>
            ) : null}
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => setModalOpen(true)}
          style={({ pressed }) => [
            {
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              borderRadius: 999,
              backgroundColor: colors.brand,
              paddingHorizontal: 12,
              paddingVertical: 7,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons name="add" size={15} color="#ffffff" />
          <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "700" }}>Ghi buổi tập</Text>
        </Pressable>
      </View>

      {error ? <Text style={{ fontSize: 13, color: colors.errorText }}>{error}</Text> : null}

      {items === null && !error ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}>
          <ActivityIndicator size="small" color={colors.brand} />
          <Text style={styles.muted}>Đang tải nhật ký…</Text>
        </View>
      ) : null}

      {items && items.length === 0 ? (
        <Text style={[styles.muted, { lineHeight: 19 }]}>
          Chưa có buổi tập tự do nào trong tuần này. Bạn có thể bấm “+ Ghi buổi tập” hoặc hoàn thành bài hướng dẫn phía
          trên rồi lưu trực tiếp.
        </Text>
      ) : null}

      {items && items.length > 0 ? (
        <View style={{ gap: 8 }}>
          {items.map((w) => {
            const muscles = (w.muscle_groups ?? []) as MuscleGroupCode[];
            const isMapOpen = expandedMapId === w.id;
            return (
              <View
                key={w.id}
                style={{
                  gap: 8,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: extraPalette.line,
                  backgroundColor: extraPalette.canvas,
                  padding: 10,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{w.activity_name}</Text>
                      <Badge text={WORKOUT_CATEGORY_LABELS[w.category] ?? w.category} bg="#ffffff" fg={colors.muted} />
                      <Badge text={WORKOUT_INTENSITY_LABELS[w.intensity]} {...INTENSITY_BADGE[w.intensity]} />
                    </View>
                    <Text style={[styles.muted, { fontSize: 12 }]}>
                      {fullDate(w.trained_on)} ·{" "}
                      <Text style={{ fontWeight: "700", color: colors.text }}>{w.duration_min} phút</Text>
                      {w.notes ? ` · ${w.notes}` : ""}
                    </Text>
                    {muscles.length > 0 ? (
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 2 }}>
                        {muscles.map((m) => (
                          <View
                            key={m}
                            style={{ borderRadius: 6, backgroundColor: "#fef2f2", paddingHorizontal: 6, paddingVertical: 2 }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: "600", color: "#b91c1c" }}>
                              {MUSCLE_GROUP_LABELS[m] ?? m}
                            </Text>
                          </View>
                        ))}
                        <Pressable onPress={() => setExpandedMapId(isMapOpen ? null : w.id)} hitSlop={6}>
                          <Text style={{ fontSize: 11, fontWeight: "700", color: colors.brand, marginLeft: 4 }}>
                            {isMapOpen ? "Ẩn hình nhân cơ" : "Xem hình nhân cơ"}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={deletingId === w.id}
                    onPress={() => handleDelete(w)}
                    hitSlop={8}
                    style={{ paddingHorizontal: 8, paddingVertical: 6 }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: colors.errorText }}>
                      {deletingId === w.id ? "Đang xoá…" : "Xoá"}
                    </Text>
                  </Pressable>
                </View>
                {isMapOpen && muscles.length > 0 ? (
                  <MuscleBodyMap
                    compact
                    primaryMuscles={muscles}
                    title="Nhóm cơ đã tập trong buổi này"
                    subtitle={w.activity_name}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      <WorkoutLogModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={(created) => setItems((prev) => (prev ? [created, ...prev] : [created]))}
      />
    </View>
  );
}
