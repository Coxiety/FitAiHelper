/**
 * Tập luyện (như ProgramList của web): gợi ý, danh sách chương trình. Không có ô "Đang tập" riêng: chương trình đang
 * theo hiện ngay trong thẻ của nó (nhãn "Đang theo", "Đã xong x/y ngày", thanh tiến độ, nút "Tiếp tục" → ngày kế
 * tiếp). Bấm thẻ → chi tiết chương trình.
 * Khối tải độc lập: hồ sơ (cảnh báo tập + chung, tuổi) · gợi ý (theo kinh nghiệm) · danh sách chương trình.
 * Enrollment đang theo chỉ để hiện nhãn và tiến độ trên thẻ; lỗi thì bỏ qua (như web), không báo lỗi trang.
 * Kéo để làm mới; quay lại tab thì tải lại ngầm.
 */
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { trainingApi } from "@/api/training";
import type { Experience } from "@/api/types/training";
import { LoaderCard } from "@/components/overview/cards";
import { ProgramCard, RecommendationBody, TrainingNotices } from "@/components/training/blocks";
import { DailyWorkoutPlanner } from "@/components/training/DailyWorkoutPlanner";
import { GuidedRoutinesSection } from "@/components/training/GuidedRoutinesSection";
import { TrainingCalendarSection } from "@/components/training/TrainingCalendarSection";
import { WorkoutLogsSection } from "@/components/training/WorkoutLogsSection";
import { colors, ErrorRetry, styles } from "@/components/ui";
import { fetchProfileFacts, PROFILE_FACTS_ERROR } from "@/lib/trainingHealth";
import { useLoader } from "@/lib/useLoader";

const openProgram = (slug: string) => router.push(`/program/${encodeURIComponent(slug)}`);
const openDay = (slug: string, n: number) => router.push(`/program/${encodeURIComponent(slug)}/day/${n}`);

type TrainingSubTab = "daily" | "calendar" | "programs";

const TRAINING_TABS: { key: TrainingSubTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "daily", label: "Hôm nay", icon: "barbell-outline" },
  { key: "calendar", label: "Lịch tập", icon: "calendar-outline" },
  { key: "programs", label: "Chương trình", icon: "layers-outline" },
];

export default function TrainingScreen() {
  // Câu trả lời kinh nghiệm chỉ giữ trong màn (không sửa hồ sơ)
  const [experience, setExperience] = useState<Experience | null>(null);
  const experienceRef = useRef(experience);
  experienceRef.current = experience;

  const profile = useLoader(fetchProfileFacts, PROFILE_FACTS_ERROR);
  const fetchRec = useCallback(() => trainingApi.recommendation(experienceRef.current), []);
  const rec = useLoader(fetchRec, "Không tải được gợi ý chương trình.", experience ?? "none");
  const current = useLoader(trainingApi.current, "Không tải được chương trình đang tập.");
  const programs = useLoader(trainingApi.list, "Không tải được danh sách chương trình. Vui lòng thử lại sau.");

  const [refreshing, setRefreshing] = useState(false);
  const [workoutRefreshKey, setWorkoutRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<TrainingSubTab>("daily");
  const reloadAll = useCallback(
    () => {
      setWorkoutRefreshKey((k) => k + 1);
      return Promise.all([profile.reload(), rec.reload(), current.reload(), programs.reload()]);
    },
    [profile.reload, rec.reload, current.reload, programs.reload],
  );
  const onRefresh = async () => {
    setRefreshing(true);
    await reloadAll();
    setRefreshing(false);
  };

  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void reloadAll();
    }, [reloadAll]),
  );

  const enrollment = current.data?.enrollment ?? null;
  const recommendedSlug = rec.data?.primary?.slug ?? null;

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
    >
      {/* Cảnh báo bệnh lý: chỉ lĩnh vực tập và chung (dinh dưỡng ở Tổng quan) */}
      <TrainingNotices profile={profile} />

      {/* Thanh tab con chia chức năng trong tab Tập luyện */}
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
                borderColor: active ? colors.brand : colors.line,
                backgroundColor: active ? colors.brand : colors.pureWhite,
                paddingHorizontal: 14,
                paddingVertical: 8,
              }}
            >
              <Ionicons name={t.icon} size={15} color={active ? colors.pureWhite : colors.muted} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: active ? colors.pureWhite : colors.text }}>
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
            onUnauthorized={() => router.replace("/login")}
          />
          <GuidedRoutinesSection
            onSaved={() => setWorkoutRefreshKey((k) => k + 1)}
            onUnauthorized={() => router.replace("/login")}
          />
        </View>
      ) : null}

      {activeTab === "calendar" ? (
        <View style={{ gap: 12 }}>
          <TrainingCalendarSection
            refreshKey={workoutRefreshKey}
            onWorkoutLogged={() => setWorkoutRefreshKey((k) => k + 1)}
            onUnauthorized={() => router.replace("/login")}
          />
          <WorkoutLogsSection
            refreshKey={workoutRefreshKey}
            onUnauthorized={() => router.replace("/login")}
          />
        </View>
      ) : null}

      {activeTab === "programs" ? (
        <View style={{ gap: 12 }}>
          <LoaderCard
            title={rec.data?.primary ? "Gợi ý cho bạn" : "Gợi ý chương trình"}
            icon="sparkles-outline"
            iconColor={colors.calo}
            iconBg="#f2eeff"
            loader={rec}
          >
            {(r) => (
              <RecommendationBody rec={r} experience={experience} onExperience={setExperience} busy={rec.loading} />
            )}
          </LoaderCard>

          <View style={{ gap: 12 }}>
            <Text style={[styles.title, { fontSize: 18, marginTop: 4 }]}>Chương trình</Text>
            {programs.data === null && !programs.error ? (
              <LoaderCard title="Đang tải danh sách" loader={programs}>
                {() => null}
              </LoaderCard>
            ) : null}
            {programs.error ? <ErrorRetry message={programs.error} onRetry={() => void programs.reload()} /> : null}
            {programs.data && programs.data.length === 0 && (
              <View style={styles.card}>
                <Text style={styles.title}>Chưa có chương trình tập nào.</Text>
                <Text style={styles.muted}>Nhóm đang soạn và kiểm tra các chương trình. Bạn có thể quay lại sau.</Text>
              </View>
            )}
            {programs.data?.map((p) => (
              <ProgramCard
                key={p.slug}
                program={p}
                recommended={p.slug === recommendedSlug}
                following={enrollment && enrollment.program_slug === p.slug && enrollment.status === "active" ? enrollment : null}
                onPress={() => openProgram(p.slug)}
                onContinue={() =>
                  enrollment?.next_day ? openDay(p.slug, enrollment.next_day) : openProgram(p.slug)
                }
              />
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}
