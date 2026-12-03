/**
 * Bọc danh sách chương trình gốc của duytanjr vào 3 tab con: Hôm nay · Lịch tập · Chương trình.
 */
import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { extraPalette } from "@/api/training-extras";
import { DailyWorkoutPlanner } from "@/components/training/DailyWorkoutPlanner";
import { GuidedRoutinesSection } from "@/components/training/GuidedRoutinesSection";
import { TrainingCalendarSection } from "@/components/training/TrainingCalendarSection";
import { WorkoutLogsSection } from "@/components/training/WorkoutLogsSection";
import { colors } from "@/components/ui";

type TrainingSubTab = "daily" | "calendar" | "programs";

const TRAINING_TABS: { key: TrainingSubTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "daily", label: "Hôm nay", icon: "barbell-outline" },
  { key: "calendar", label: "Lịch tập", icon: "calendar-outline" },
  { key: "programs", label: "Chương trình", icon: "layers-outline" },
];

export function TrainingHub({
  refreshSignal = 0,
  onUnauthorized,
  children,
}: {
  refreshSignal?: number;
  onUnauthorized: () => void;
  children: ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<TrainingSubTab>("daily");
  const [workoutRefreshKey, setWorkoutRefreshKey] = useState(0);
  const effectiveKey = workoutRefreshKey + refreshSignal;

  return (
    <View style={{ gap: 12 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      >
        {TRAINING_TABS.map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setActiveTab(t.key)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? colors.brand : extraPalette.line,
                backgroundColor: active ? colors.brand : colors.white,
                paddingHorizontal: 14,
                paddingVertical: 8,
              }}
            >
              <Ionicons name={t.icon} size={15} color={active ? colors.white : colors.muted} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: active ? colors.white : colors.text }}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {activeTab === "daily" ? (
        <View style={{ gap: 12 }}>
          <DailyWorkoutPlanner
            onWorkoutLogged={() => setWorkoutRefreshKey((k) => k + 1)}
            onUnauthorized={onUnauthorized}
          />
          <GuidedRoutinesSection
            onSaved={() => setWorkoutRefreshKey((k) => k + 1)}
            onUnauthorized={onUnauthorized}
          />
        </View>
      ) : null}

      {activeTab === "calendar" ? (
        <View style={{ gap: 12 }}>
          <TrainingCalendarSection
            refreshKey={effectiveKey}
            onWorkoutLogged={() => setWorkoutRefreshKey((k) => k + 1)}
            onUnauthorized={onUnauthorized}
          />
          <WorkoutLogsSection
            refreshKey={effectiveKey}
            onUnauthorized={onUnauthorized}
          />
        </View>
      ) : null}

      {activeTab === "programs" ? <View style={{ gap: 12 }}>{children}</View> : null}
    </View>
  );
}
