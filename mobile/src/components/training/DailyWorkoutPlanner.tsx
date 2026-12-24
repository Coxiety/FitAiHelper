/**
 * Lịch tập hôm nay cá nhân hóa theo hồ sơ (Calisthenics + Tạ/Máy) kèm chọn số set & bản đồ nhóm cơ.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { ApiError } from "@/api/client";
import { extraPalette, hasExercise3d, trainingExtrasApi } from "@/api/training-extras";
import {
  friendlyTrainingError,
  MUSCLE_GROUP_LABELS,
  type CuratedExercise,
  type DailyWorkoutPlan,
  type ExerciseSource,
  type MuscleGroupCode,
  type WorkoutLogCategory,
  type WorkoutLogItem,
} from "@/api/training-extras";
import { Exercise3DModal } from "@/components/training/Exercise3DModal";
import { MuscleBodyMap } from "@/components/training/MuscleBodyMap";
import { Badge, Button, colors, styles as uiStyles } from "@/components/ui";
import { safeHttpUrl } from "@/lib/markdown";

interface DailyWorkoutPlannerProps {
  onWorkoutLogged: () => void;
  onUnauthorized: () => void;
}

const FOCUS_TABS: { value: string; label: string }[] = [
  { value: "auto", label: "AI Tự động" },
  { value: "calisthenics", label: "Calisthenics" },
  { value: "weights", label: "Tạ & Máy" },
  { value: "upper", label: "Thân trên" },
  { value: "lower", label: "Thân dưới" },
];

const TRACK_FILTERS: { value: "all" | "calisthenics" | "weights"; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "calisthenics", label: "Calisthenics" },
  { value: "weights", label: "Tạ & Máy" },
];

interface SelectedEntry {
  exercise: CuratedExercise;
  sets: number;
}

function uniqueMuscles(list: MuscleGroupCode[]): MuscleGroupCode[] {
  const seen = new Set<MuscleGroupCode>();
  const out: MuscleGroupCode[] = [];
  for (const m of list) {
    if (!seen.has(m)) {
      seen.add(m);
      out.push(m);
    }
  }
  return out;
}

function ExerciseSourceLinks({
  sources,
  note,
  prefix = "Nguồn",
  withTopBorder = false,
}: {
  sources?: ExerciseSource[];
  note?: string;
  prefix?: string;
  withTopBorder?: boolean;
}) {
  const safe = (sources ?? [])
    .map((s) => ({ ...s, safeUrl: safeHttpUrl(s.url) }))
    .filter((s): s is ExerciseSource & { safeUrl: string } => Boolean(s.safeUrl));
  if (safe.length === 0) return null;

  const openUrl = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Không mở được liên kết.");
    }
  };

  return (
    <View style={[styles.sourceBox, withTopBorder && styles.sourceFooterBox]}>
      <Text style={styles.sourceText}>
        {prefix}:{" "}
        {safe.map((s, i) => (
          <Text key={`${s.safeUrl}-${s.label}`}>
            {i > 0 ? ", " : ""}
            <Text
              style={styles.sourceLink}
              onPress={() => void openUrl(s.safeUrl)}
              accessibilityRole="link"
            >
              {s.label}
            </Text>
          </Text>
        ))}
      </Text>
      {note ? <Text style={styles.sourceText}>{note}</Text> : null}
    </View>
  );
}

function ExerciseGuideLinks({
  exercise,
  onOpen3D,
}: {
  exercise: CuratedExercise;
  onOpen3D: (ex: CuratedExercise) => void;
}) {
  const show3d = hasExercise3d(exercise.id);
  const videoHref = exercise.video_url ? safeHttpUrl(exercise.video_url) : null;
  if (!show3d && !videoHref) return null;

  const openVideo = async () => {
    if (!videoHref) return;
    try {
      await Linking.openURL(videoHref);
    } catch {
      Alert.alert("Không mở được liên kết.");
    }
  };

  return (
    <View style={styles.guideRow}>
      {show3d ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xem mô hình 3D ${exercise.name}`}
          onPress={() => onOpen3D(exercise)}
          hitSlop={4}
          style={({ pressed }) => [styles.guideBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="cube-outline" size={14} color={colors.brand} />
          <Text style={styles.guideBtnText}>Xem 3D</Text>
        </Pressable>
      ) : null}
      {videoHref ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Xem hướng dẫn ${exercise.name} trên YouTube`}
          onPress={() => void openVideo()}
          hitSlop={4}
          style={({ pressed }) => [styles.guideBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="play-circle-outline" size={14} color={colors.brand} />
          <Text style={styles.guideBtnText}>Xem hướng dẫn</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function DailyWorkoutPlanner({ onWorkoutLogged, onUnauthorized }: DailyWorkoutPlannerProps) {
  const [focus, setFocus] = useState<string>("auto");
  const [plan, setPlan] = useState<DailyWorkoutPlan | null>(null);
  const [viewing3D, setViewing3D] = useState<CuratedExercise | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<SelectedEntry[]>([]);
  const [showCatalog, setShowCatalog] = useState(false);
  const [catalogTrack, setCatalogTrack] = useState<"all" | "calisthenics" | "weights">("all");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [completedSummary, setCompletedSummary] = useState<{
    log: WorkoutLogItem;
    exerciseCount: number;
    totalSets: number;
    primary: MuscleGroupCode[];
    secondary: MuscleGroupCode[];
  } | null>(null);

  const loadPlan = useCallback(
    (targetFocus: string, refresh = false) => {
      if (refresh) {
        setRefreshing(true);
        setCompletedSummary(null);
      } else {
        setLoading(true);
      }
      setError("");
      trainingExtrasApi
        .dailyPlan(targetFocus, undefined, refresh)
        .then((res) => {
          setPlan(res);
          setSelected(
            res.recommended_exercises.map((ex) => ({
              exercise: ex,
              sets: Math.max(1, Math.min(8, ex.default_sets || res.recommended_sets_per_exercise || 3)),
            })),
          );
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            onUnauthorized();
            return;
          }
          setError(
            friendlyTrainingError(
              err,
              "Không tải được giáo án AI hôm nay.",
              "Giáo án AI đang tải lâu hơn bình thường, vui lòng thử lại.",
            ),
          );
        })
        .finally(() => {
          setLoading(false);
          setRefreshing(false);
        });
    },
    [onUnauthorized],
  );

  useEffect(() => {
    loadPlan(focus);
  }, [focus, loadPlan]);

  const selectedIds = useMemo(() => new Set(selected.map((s) => s.exercise.id)), [selected]);

  const { livePrimary, liveSecondary, totalSets, estimatedMinutes } = useMemo(() => {
    const prim: MuscleGroupCode[] = [];
    const sec: MuscleGroupCode[] = [];
    let setsCount = 0;
    let mins = 0;
    for (const item of selected) {
      setsCount += item.sets;
      mins += item.sets * (item.exercise.est_min_per_set || 2.5);
      prim.push(...(item.exercise.primary_muscles ?? []));
      sec.push(...(item.exercise.secondary_muscles ?? []));
    }
    const pUniq = uniqueMuscles(prim);
    const pSet = new Set(pUniq);
    const sUniq = uniqueMuscles(sec).filter((m) => !pSet.has(m));
    return {
      livePrimary: pUniq,
      liveSecondary: sUniq,
      totalSets: setsCount,
      estimatedMinutes: selected.length > 0 ? Math.max(8, Math.round(mins + 4)) : 0,
    };
  }, [selected]);

  const catalogExercises = useMemo(() => {
    const all = plan?.all_exercises ?? [];
    if (catalogTrack === "all") return all;
    if (catalogTrack === "weights") {
      return all.filter((ex) => ex.track === "weights" || ex.track === "weights_machines");
    }
    return all.filter((ex) => ex.track === catalogTrack);
  }, [plan, catalogTrack]);

  const updateSets = (id: string, delta: number) => {
    setSelected((prev) =>
      prev.map((item) =>
        item.exercise.id === id
          ? { ...item, sets: Math.max(1, Math.min(8, item.sets + delta)) }
          : item,
      ),
    );
  };

  const toggleExercise = (ex: CuratedExercise) => {
    setSelected((prev) => {
      if (prev.some((s) => s.exercise.id === ex.id)) {
        return prev.filter((s) => s.exercise.id !== ex.id);
      }
      const fallbackSets = plan?.recommended_sets_per_exercise ?? 3;
      return [...prev, { exercise: ex, sets: Math.max(1, Math.min(8, ex.default_sets || fallbackSets)) }];
    });
  };

  const handleResetToAi = () => {
    if (!plan) return;
    setSelected(
      plan.recommended_exercises.map((ex) => ({
        exercise: ex,
        sets: Math.max(1, Math.min(8, ex.default_sets || plan.recommended_sets_per_exercise || 3)),
      })),
    );
    setCompletedSummary(null);
  };

  const handleCompleteAndSave = async () => {
    if (selected.length === 0 || !plan) return;
    setSaving(true);
    setSaveError("");
    const combinedMuscles = uniqueMuscles([...livePrimary, ...liveSecondary]);
    const focusLabel = FOCUS_TABS.find((t) => t.value === focus)?.label ?? "Buổi tập AI";
    const summaryText = selected.map((s) => `${s.exercise.name} (${s.sets} set)`).join(", ");
    const hasCardio = selected.every((s) => s.exercise.track === "cardio");
    const hasMobility = selected.every((s) => s.exercise.track === "mobility");
    const category: WorkoutLogCategory = hasCardio ? "cardio" : hasMobility ? "mobility" : "strength";

    try {
      const created = await trainingExtrasApi.createWorkout({
        activity_name: `${focusLabel} · ${selected.length} bài (${totalSets} set)`,
        duration_min: estimatedMinutes,
        category,
        intensity: plan.recommended_intensity,
        notes: summaryText.slice(0, 380),
        muscle_groups: combinedMuscles,
      });
      setCompletedSummary({
        log: created,
        exerciseCount: selected.length,
        totalSets,
        primary: livePrimary,
        secondary: liveSecondary,
      });
      onWorkoutLogged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setSaveError(friendlyTrainingError(err, "Không lưu được buổi tập."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[uiStyles.card, { gap: 12 }]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          <Ionicons name="barbell-outline" size={18} color={colors.brand} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={uiStyles.title}>Lịch Tập Hôm Nay (Calisthenics &amp; Tạ)</Text>
          <Text style={styles.subtitle}>
            AI tự đề xuất số bài &amp; thời lượng theo hồ sơ; tùy chỉnh số set và xem bản đồ cơ.
          </Text>
        </View>
      </View>

      {/* Focus Tabs */}
      <View style={styles.tabWrap}>
        {FOCUS_TABS.map((tab) => {
          const active = focus === tab.value;
          return (
            <Pressable
              key={tab.value}
              onPress={() => {
                setFocus(tab.value);
                setCompletedSummary(null);
              }}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {loading && !plan ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}>
          <ActivityIndicator size="small" color={colors.brand} />
          <Text style={styles.subtitle}>Đang tính buổi tập phù hợp với hồ sơ…</Text>
        </View>
      ) : null}

      {plan ? (
        <>
          {/* AI Summary Box */}
          <View style={styles.aiBox}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Badge
                text={`AI gợi ý: ${plan.recommended_exercise_count} bài · ~${plan.recommended_duration_min} phút`}
                bg={extraPalette.pureWhite}
                fg={colors.brand}
              />
              <Badge
                text={plan.recommended_level === "beginner" ? "Mức Người mới" : "Mức Trung bình"}
                bg={extraPalette.surfaceMuted}
                fg={colors.text}
              />
            </View>
            <Text style={styles.rationaleText}>{plan.rationale}</Text>
            {plan.profile_equipment.length > 0 ? (
              <Text style={styles.metaText}>Thiết bị hồ sơ: {plan.profile_equipment.join(", ")}</Text>
            ) : null}
            <View style={{ flexDirection: "row", marginTop: 2 }}>
              <Pressable
                onPress={() => loadPlan(focus, true)}
                disabled={loading || refreshing}
                style={[styles.regenerateBtn, (loading || refreshing) && { opacity: 0.6 }]}
              >
                {refreshing ? (
                  <ActivityIndicator size="small" color={colors.brand} />
                ) : (
                  <Ionicons name="refresh-outline" size={14} color={colors.brand} />
                )}
                <Text style={styles.regenerateText}>
                  {refreshing ? "Đang gợi ý lại…" : "Gợi ý lại các bài tập"}
                </Text>
              </Pressable>
            </View>
            {plan.safety_restrictions.length > 0 || plan.health_warnings.length > 0 ? (
              <View style={styles.warnBox}>
                <Text style={styles.warnTitle}>Lưu ý an toàn cá nhân hóa</Text>
                {plan.safety_restrictions.map((r) => (
                  <Text key={r} style={styles.warnItem}>
                    • {r}
                  </Text>
                ))}
                {plan.health_warnings.map((w, idx) => (
                  <Text key={`${w.id ?? "warn"}-${idx}`} style={styles.warnItem}>
                    • {w.message}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>

          {/* Live Body Map */}
          <MuscleBodyMap
            primaryMuscles={livePrimary}
            secondaryMuscles={liveSecondary}
            title="Nhóm cơ dự kiến rèn hôm nay"
            subtitle={`${selected.length} bài · ${totalSets} set · ~${estimatedMinutes} phút`}
          />

          {/* Selected Exercises Header + Actions */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Bài tập hôm nay ({selected.length})</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              <Pressable onPress={handleResetToAi} style={styles.smallGhostBtn}>
                <Text style={styles.smallGhostText}>Đặt lại</Text>
              </Pressable>
              <Pressable onPress={() => setShowCatalog((v) => !v)} style={styles.smallDarkBtn}>
                <Text style={styles.smallDarkText}>{showCatalog ? "Đóng thư viện" : "+ Thêm bài tập"}</Text>
              </Pressable>
            </View>
          </View>

          {/* Selected Exercises List */}
          <View style={{ gap: 8 }}>
            {selected.map(({ exercise, sets }) => (
              <View key={exercise.id} style={styles.exerciseCard}>
                <View style={styles.exTopRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.exName}>{exercise.name}</Text>
                    <Text style={styles.exMeta}>
                      {exercise.equipment} · {exercise.default_reps} · ~
                      {Math.max(2, Math.round(sets * (exercise.est_min_per_set || 2.5)))} phút
                    </Text>
                  </View>
                  <Pressable onPress={() => toggleExercise(exercise)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={16} color={colors.errorText} />
                  </Pressable>
                </View>

                <Text style={styles.exNote}>{exercise.notes}</Text>
                <ExerciseGuideLinks exercise={exercise} onOpen3D={setViewing3D} />

                <View style={styles.exBottomRow}>
                  <View style={styles.muscleRow}>
                    {exercise.primary_muscles.map((m) => (
                      <View key={m} style={styles.muscleChip}>
                        <Text style={styles.muscleChipText}>{MUSCLE_GROUP_LABELS[m] ?? m}</Text>
                      </View>
                    ))}
                  </View>

                  {/* Set Stepper */}
                  <View style={styles.stepper}>
                    <Pressable
                      onPress={() => updateSets(exercise.id, -1)}
                      disabled={sets <= 1}
                      style={[styles.stepBtn, sets <= 1 && { opacity: 0.4 }]}
                    >
                      <Ionicons name="remove" size={14} color={colors.text} />
                    </Pressable>
                    <Text style={styles.stepVal}>{sets} set</Text>
                    <Pressable
                      onPress={() => updateSets(exercise.id, 1)}
                      disabled={sets >= 8}
                      style={[styles.stepBtn, sets >= 8 && { opacity: 0.4 }]}
                    >
                      <Ionicons name="add" size={14} color={colors.text} />
                    </Pressable>
                  </View>
                </View>
                <ExerciseSourceLinks sources={exercise.sources} />
              </View>
            ))}
          </View>

          {/* Catalog Picker */}
          {showCatalog ? (
            <View style={styles.catalogBox}>
              <Text style={styles.sectionTitle}>Thư viện Calisthenics &amp; Tạ / Máy tập</Text>
              <View style={styles.tabWrap}>
                {TRACK_FILTERS.map((tf) => {
                  const active = catalogTrack === tf.value;
                  return (
                    <Pressable
                      key={tf.value}
                      onPress={() => setCatalogTrack(tf.value)}
                      style={[styles.tabBtn, active && styles.tabBtnActive]}
                    >
                      <Text style={[styles.tabText, active && styles.tabTextActive]}>{tf.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ gap: 6 }}>
                {catalogExercises.map((ex) => {
                  const isSelected = selectedIds.has(ex.id);
                  return (
                    <View
                      key={ex.id}
                      style={[styles.catalogItemCard, isSelected && styles.catalogItemActive]}
                    >
                      <Pressable onPress={() => toggleExercise(ex)} style={styles.catalogItemPress}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.exName}>{ex.name}</Text>
                          <Text style={styles.exMeta}>
                            {ex.equipment} · {ex.default_reps}
                          </Text>
                        </View>
                        <Badge
                          text={isSelected ? "Đã chọn" : `+ ${ex.default_sets} set`}
                          bg={isSelected ? extraPalette.brandSoft : extraPalette.surfaceMuted}
                          fg={isSelected ? colors.brand : colors.muted}
                        />
                      </Pressable>
                      <View style={{ paddingHorizontal: 10, paddingBottom: 8, gap: 4 }}>
                        <ExerciseGuideLinks exercise={ex} onOpen3D={setViewing3D} />
                        <ExerciseSourceLinks sources={ex.sources} />
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Complete & Log Session Button */}
          {selected.length > 0 ? (
            <View style={{ gap: 6 }}>
              {saveError ? <Text style={styles.errorText}>{saveError}</Text> : null}
              <Button
                title={`Hoàn thành & Lưu buổi tập (~${estimatedMinutes} phút · ${selected.length} bài)`}
                loading={saving}
                onPress={() => void handleCompleteAndSave()}
              />
            </View>
          ) : null}

          {/* Post-Workout Muscle Summary */}
          {completedSummary ? (
            <View style={styles.completedBox}>
              <Text style={styles.completedTitle}>Sau buổi tập — Đã lưu vào nhật ký!</Text>
              <Text style={styles.completedMeta}>
                {completedSummary.exerciseCount} bài · {completedSummary.totalSets} set ·{" "}
                {completedSummary.log.duration_min} phút
              </Text>
              <MuscleBodyMap
                compact
                primaryMuscles={completedSummary.primary}
                secondaryMuscles={completedSummary.secondary}
                title="Nhóm cơ đã tập xong hôm nay"
                subtitle={completedSummary.log.activity_name}
              />
            </View>
          ) : null}

          <ExerciseSourceLinks
            sources={plan.sources}
            note={plan.source_note}
            prefix="Nguồn tham khảo"
            withTopBorder
          />
        </>
      ) : null}

      <Exercise3DModal exercise={viewing3D} onClose={() => setViewing3D(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: extraPalette.line,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: extraPalette.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  subtitle: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  tabWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  tabBtn: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.canvas,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  tabBtnActive: {
    borderColor: colors.brand,
    backgroundColor: colors.brand,
  },
  tabText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
  },
  tabTextActive: {
    color: extraPalette.pureWhite,
  },
  errorText: {
    fontSize: 13,
    color: colors.errorText,
  },
  aiBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: extraPalette.brandSoft,
    backgroundColor: extraPalette.brandSoft,
    padding: 12,
    gap: 6,
  },
  rationaleText: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 19,
  },
  metaText: {
    fontSize: 11,
    color: colors.muted,
  },
  regenerateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.brand,
    backgroundColor: extraPalette.pureWhite,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  regenerateText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.brand,
  },
  warnBox: {
    marginTop: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.warnBorder,
    backgroundColor: colors.warnBg,
    padding: 9,
    gap: 2,
  },
  warnTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.warnText,
  },
  warnItem: {
    fontSize: 11,
    color: colors.warnText,
    lineHeight: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  smallGhostBtn: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: extraPalette.line,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  smallGhostText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
  },
  smallDarkBtn: {
    borderRadius: 999,
    backgroundColor: colors.text,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  smallDarkText: {
    fontSize: 11,
    fontWeight: "600",
    color: extraPalette.pureWhite,
  },
  exerciseCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.canvas,
    padding: 11,
    gap: 6,
  },
  exTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  exName: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  exMeta: {
    fontSize: 11,
    color: colors.muted,
  },
  exNote: {
    fontSize: 12,
    color: colors.muted,
  },
  exBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 2,
  },
  muscleRow: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  muscleChip: {
    borderRadius: 6,
    backgroundColor: "#fef2f2",
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  muscleChipText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#b91c1c",
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.pureWhite,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  stepBtn: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  stepVal: {
    minWidth: 46,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
  },
  catalogBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.canvas,
    padding: 11,
    gap: 8,
  },
  catalogItemCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.pureWhite,
  },
  catalogItemPress: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: 10,
  },
  guideRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
  },
  guideBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 2,
  },
  guideBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.brand,
  },
  sourceBox: {
    gap: 2,
  },
  sourceFooterBox: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: extraPalette.line,
  },
  sourceText: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
  sourceLink: {
    textDecorationLine: "underline",
  },
  catalogItemActive: {
    borderColor: colors.brand,
    backgroundColor: extraPalette.brandSoft,
  },
  completedBox: {
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#6ee7b7",
    backgroundColor: "#ecfdf5",
    padding: 12,
    gap: 8,
  },
  completedTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#065f46",
  },
  completedMeta: {
    fontSize: 13,
    color: "#047857",
  },
});
