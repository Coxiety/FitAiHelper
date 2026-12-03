/**
 * Lịch tập luyện & điểm danh ngày đã tập theo tháng (Mobile React Native).
 */
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { ApiError } from "@/api/client";
import { extraPalette, trainingExtrasApi } from "@/api/training-extras";
import {
  friendlyTrainingError,
  MUSCLE_GROUP_LABELS,
  type CalendarDaySummary,
  type MuscleGroupCode,
  type TrainingCalendar,
} from "@/api/training-extras";
import { MuscleBodyMap } from "@/components/training/MuscleBodyMap";
import { Badge, Button, colors, styles as uiStyles } from "@/components/ui";
import { fullDate } from "@/lib/dates";

interface TrainingCalendarSectionProps {
  refreshKey?: number;
  onWorkoutLogged: () => void;
  onUnauthorized: () => void;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function shiftMonth(monthStr: string, delta: number): string {
  const [yStr, mStr] = monthStr.split("-");
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function currentMonthVn(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function buildMonthCells(monthStr: string): (string | null)[] {
  const [yStr, mStr] = monthStr.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const first = new Date(year, monthIdx, 1);
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const mondayFirstOffset = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = Array(mondayFirstOffset).fill(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${monthStr}-${String(d).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function TrainingCalendarSection({
  refreshKey = 0,
  onWorkoutLogged,
  onUnauthorized,
}: TrainingCalendarSectionProps) {
  const [month, setMonth] = useState<string>(currentMonthVn);
  const [data, setData] = useState<TrainingCalendar | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState<string>("");

  const [quickOpen, setQuickOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("Buổi tập hoàn thành");
  const [quickMinutes, setQuickMinutes] = useState("30");
  const [savingQuick, setSavingQuick] = useState(false);
  const [quickError, setQuickError] = useState("");

  const loadCalendar = useCallback(
    (targetMonth: string) => {
      setLoading(true);
      setError("");
      trainingExtrasApi
        .calendar(targetMonth)
        .then((res) => {
          setData(res);
          setSelectedDate((prev) => {
            if (prev && prev.startsWith(res.month)) return prev;
            if (res.today.startsWith(res.month)) return res.today;
            return `${res.month}-01`;
          });
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            onUnauthorized();
            return;
          }
          setError(friendlyTrainingError(err, "Không tải được lịch tập luyện."));
        })
        .finally(() => setLoading(false));
    },
    [onUnauthorized],
  );

  useEffect(() => {
    loadCalendar(month);
  }, [month, refreshKey, loadCalendar]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDaySummary>();
    for (const d of data?.days ?? []) {
      map.set(d.date, d);
    }
    return map;
  }, [data]);

  const cells = useMemo(() => buildMonthCells(month), [month]);
  const selectedDay = selectedDate ? byDate.get(selectedDate) ?? null : null;
  const isFutureBeyondAllowed = Boolean(data && selectedDate && selectedDate > data.today);

  const handleQuickMarkDay = async () => {
    if (!selectedDate) return;
    const mins = Math.max(1, Math.min(600, Number(quickMinutes) || 30));
    const title = quickTitle.trim() || "Buổi tập hoàn thành";
    setSavingQuick(true);
    setQuickError("");
    try {
      await trainingExtrasApi.createWorkout({
        activity_name: title,
        duration_min: mins,
        category: "strength",
        intensity: "moderate",
        trained_on: selectedDate,
        notes: "Đánh dấu trực tiếp từ Lịch tập luyện",
      });
      setQuickOpen(false);
      loadCalendar(month);
      onWorkoutLogged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setQuickError(friendlyTrainingError(err, "Không đánh dấu được ngày tập."));
    } finally {
      setSavingQuick(false);
    }
  };

  const [yLabel, mLabel] = month.split("-");

  return (
    <View style={[uiStyles.card, { gap: 12 }]}>
      {/* Header + Month Switch */}
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          <Ionicons name="calendar-outline" size={18} color={colors.brand} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={uiStyles.title}>Lịch Tập &amp; Điểm Danh</Text>
          <Text style={styles.subtitle}>Ngày có dấu ✓ màu xanh là ngày đã tập.</Text>
        </View>
      </View>

      <View style={styles.monthBar}>
        <Pressable onPress={() => setMonth((m) => shiftMonth(m, -1))} hitSlop={8} style={styles.navBtn}>
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </Pressable>
        <Text style={styles.monthTitle}>
          Tháng {Number(mLabel)} / {yLabel}
        </Text>
        <Pressable onPress={() => setMonth((m) => shiftMonth(m, 1))} hitSlop={8} style={styles.navBtn}>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </Pressable>
      </View>

      {/* Summary Stats */}
      {data ? (
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, { backgroundColor: "#ecfdf5", borderColor: "#6ee7b7" }]}>
            <Text style={styles.statLabel}>Ngày đã tập</Text>
            <Text style={[styles.statVal, { color: "#065f46" }]}>{data.trained_days_count} ngày</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Tổng buổi</Text>
            <Text style={styles.statVal}>{data.total_sessions} buổi</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Thời gian</Text>
            <Text style={styles.statVal}>{data.total_minutes} phút</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: colors.warnBg, borderColor: colors.warnBorder }]}>
            <Text style={[styles.statLabel, { color: colors.warnText }]}>Chuỗi liên tiếp</Text>
            <Text style={[styles.statVal, { color: colors.warnText }]}>{data.current_streak_days} ngày</Text>
          </View>
        </View>
      ) : null}

      {error ? <Text style={{ color: colors.errorText, fontSize: 13 }}>{error}</Text> : null}

      {loading && !data ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}>
          <ActivityIndicator size="small" color={colors.brand} />
          <Text style={styles.subtitle}>Đang tải lịch tập luyện…</Text>
        </View>
      ) : null}

      {/* Calendar Grid */}
      {data ? (
        <>
          <View style={styles.calendarBox}>
            <View style={styles.weekRow}>
              {WEEKDAYS.map((wd) => (
                <Text key={wd} style={styles.weekText}>
                  {wd}
                </Text>
              ))}
            </View>
            <View style={styles.gridWrap}>
              {cells.map((iso, idx) => {
                if (!iso) {
                  return <View key={`e-${idx}`} style={styles.dayCellEmpty} />;
                }
                const dayNum = Number(iso.slice(8, 10));
                const summary = byDate.get(iso);
                const trained = Boolean(summary && summary.sessions_count > 0);
                const isToday = iso === data.today;
                const isSelected = iso === selectedDate;
                return (
                  <Pressable
                    key={iso}
                    onPress={() => {
                      setSelectedDate(iso);
                      setQuickOpen(false);
                      setQuickError("");
                    }}
                    style={[
                      styles.dayCell,
                      trained && styles.dayCellTrained,
                      isToday && styles.dayCellToday,
                      isSelected && styles.dayCellSelected,
                    ]}
                  >
                    <Text style={[styles.dayNum, trained && styles.dayNumTrained]}>{dayNum}</Text>
                    {trained ? (
                      <View style={styles.checkBadge}>
                        <Ionicons name="checkmark" size={10} color="#ffffff" />
                      </View>
                    ) : isToday ? (
                      <Text style={{ fontSize: 8, color: colors.brand, fontWeight: "700" }}>Nay</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Selected Day Detail */}
          <View style={styles.detailBox}>
            <View style={styles.detailHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.detailTitle}>{selectedDate ? fullDate(selectedDate) : ""}</Text>
                <Text style={styles.subtitle}>
                  {selectedDay
                    ? `Đã tập ${selectedDay.sessions_count} buổi · ${selectedDay.total_minutes} phút`
                    : "Chưa có buổi tập nào trong ngày này."}
                </Text>
              </View>
              {!isFutureBeyondAllowed ? (
                <Pressable onPress={() => setQuickOpen((v) => !v)} style={styles.markBtn}>
                  <Ionicons name="add" size={14} color="#ffffff" />
                  <Text style={styles.markBtnText}>Đánh dấu đã tập</Text>
                </Pressable>
              ) : null}
            </View>

            {quickOpen ? (
              <View style={styles.quickForm}>
                <Text style={styles.formLabel}>Tên buổi tập</Text>
                <TextInput
                  value={quickTitle}
                  onChangeText={setQuickTitle}
                  placeholder="VD: Chống đẩy & Squat"
                  style={uiStyles.input}
                />
                <Text style={styles.formLabel}>Thời lượng (phút)</Text>
                <TextInput
                  value={quickMinutes}
                  onChangeText={setQuickMinutes}
                  keyboardType="number-pad"
                  style={uiStyles.input}
                />
                {quickError ? <Text style={{ color: colors.errorText, fontSize: 12 }}>{quickError}</Text> : null}
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Button title="Huỷ" variant="secondary" onPress={() => setQuickOpen(false)} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button title="Lưu & Đánh dấu" loading={savingQuick} onPress={() => void handleQuickMarkDay()} />
                  </View>
                </View>
              </View>
            ) : null}

            {selectedDay ? (
              <View style={{ gap: 8 }}>
                {selectedDay.entries.map((entry) => (
                  <View key={entry.id} style={styles.entryCard}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.text }}>
                        {entry.title}
                      </Text>
                      <Badge
                        text={entry.source === "program" ? "Chương trình" : `${entry.duration_min} phút`}
                        bg={extraPalette.brandSoft}
                        fg={colors.brand}
                      />
                    </View>
                    {entry.notes ? <Text style={styles.subtitle}>{entry.notes}</Text> : null}
                    {entry.muscle_groups.length > 0 ? (
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                        {entry.muscle_groups.map((m) => (
                          <View
                            key={m}
                            style={{ borderRadius: 6, backgroundColor: "#fef2f2", paddingHorizontal: 6, paddingVertical: 2 }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: "600", color: "#b91c1c" }}>
                              {MUSCLE_GROUP_LABELS[m as MuscleGroupCode] ?? m}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ))}
                {selectedDay.muscle_groups.length > 0 ? (
                  <MuscleBodyMap
                    compact
                    primaryMuscles={selectedDay.muscle_groups}
                    title="Nhóm cơ đã tập trong ngày"
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 8,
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
  monthBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.canvas,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navBtn: {
    padding: 4,
  },
  monthTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statCard: {
    width: "48.5%",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.canvas,
    padding: 10,
  },
  statLabel: {
    fontSize: 11,
    color: colors.muted,
  },
  statVal: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
    marginTop: 2,
  },
  calendarBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.pureWhite,
    padding: 10,
  },
  weekRow: {
    flexDirection: "row",
    marginBottom: 6,
  },
  weekText: {
    flex: 1,
    textAlign: "center",
    fontSize: 11,
    fontWeight: "700",
    color: colors.muted,
  },
  gridWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dayCellEmpty: {
    width: "14.285%",
    height: 46,
  },
  dayCell: {
    width: "14.285%",
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "transparent",
    paddingVertical: 2,
  },
  dayCellTrained: {
    backgroundColor: "#ecfdf5",
    borderColor: "#6ee7b7",
  },
  dayCellToday: {
    borderColor: colors.brand,
  },
  dayCellSelected: {
    borderWidth: 2,
    borderColor: colors.brandDark,
  },
  dayNum: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
  },
  dayNumTrained: {
    color: "#065f46",
    fontWeight: "700",
  },
  checkBadge: {
    marginTop: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#059669",
    alignItems: "center",
    justifyContent: "center",
  },
  detailBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.canvas,
    padding: 12,
    gap: 10,
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  detailTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  markBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    backgroundColor: colors.brand,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  markBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: extraPalette.pureWhite,
  },
  quickForm: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: extraPalette.brandSoft,
    backgroundColor: extraPalette.pureWhite,
    padding: 10,
    gap: 8,
  },
  formLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
  entryCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.pureWhite,
    padding: 10,
    gap: 6,
  },
});
