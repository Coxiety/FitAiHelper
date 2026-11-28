/**
 * Thẻ Chỉ số Sức khỏe & Căn cứ Khoa học (bản native của frontend/src/components/dashboard/HealthMetricsCard.tsx):
 * BMI (WHO Châu Á WPRO & Quốc tế), BMR, TDEE, Calo mục tiêu, Macro và 7 tài liệu tham khảo y khoa.
 */
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";

import { formatNumber, type ProfileMetrics } from "@/api/types/progress";
import { colors, LinkText, Notice, styles } from "@/components/ui";
import { safeHttpUrl } from "@/lib/markdown";
import { openOnboarding } from "@/lib/navigation";
import { missingFieldsText } from "@/lib/profileFields";

type BmiStandard = "asia" | "global";

interface BmiBand {
  label: string;
  range: string;
  min: number;
  max: number;
  color: string;
  bg: string;
  fg: string;
}

const ASIA_BMI_BANDS: BmiBand[] = [
  { label: "Thiếu cân", range: "< 18.5", min: 14, max: 18.5, color: "#38bdf8", bg: "#e0f2fe", fg: "#0369a1" },
  { label: "Bình thường", range: "18.5 – 22.9", min: 18.5, max: 23, color: "#2ebd85", bg: "#dcfce7", fg: "#15803d" },
  { label: "Thừa cân", range: "23.0 – 24.9", min: 23, max: 25, color: "#f59e0b", bg: "#fef3c7", fg: "#92400e" },
  { label: "Béo phì", range: "≥ 25.0", min: 25, max: 35, color: "#ef4444", bg: "#fee2e2", fg: "#b91c1c" },
];

const GLOBAL_BMI_BANDS: BmiBand[] = [
  { label: "Thiếu cân", range: "< 18.5", min: 14, max: 18.5, color: "#38bdf8", bg: "#e0f2fe", fg: "#0369a1" },
  { label: "Bình thường", range: "18.5 – 24.9", min: 18.5, max: 25, color: "#2ebd85", bg: "#dcfce7", fg: "#15803d" },
  { label: "Thừa cân", range: "25.0 – 29.9", min: 25, max: 30, color: "#f59e0b", bg: "#fef3c7", fg: "#92400e" },
  { label: "Béo phì", range: "≥ 30.0", min: 30, max: 35, color: "#ef4444", bg: "#fee2e2", fg: "#b91c1c" },
];

function bandColors(category: string | null, bands: BmiBand[]): { bg: string; fg: string } {
  const found = bands.find((b) => b.label === category);
  return found ? { bg: found.bg, fg: found.fg } : { bg: colors.surfaceMuted, fg: colors.text };
}

function bmiMarkerPct(bmi: number): number {
  const minScale = 14;
  const maxScale = 35;
  const clamped = Math.min(Math.max(bmi, minScale), maxScale);
  return ((clamped - minScale) / (maxScale - minScale)) * 100;
}

export function HealthMetricsCard({ metrics }: { metrics: ProfileMetrics }) {
  const [bmiStandard, setBmiStandard] = useState<BmiStandard>("asia");
  const [showRefs, setShowRefs] = useState(false);

  const bands = bmiStandard === "asia" ? ASIA_BMI_BANDS : GLOBAL_BMI_BANDS;
  const activeCategory = bmiStandard === "asia" ? metrics.bmi_asia_category : metrics.bmi_category;
  const activeBadge = bandColors(activeCategory, bands);
  const scaleSpan = 35 - 14;

  const pKcal = (metrics.protein_g ?? 0) * 4;
  const fKcal = (metrics.fat_g ?? 0) * 9;
  const cKcal = (metrics.carb_g ?? 0) * 4;
  const macroTotalKcal = Math.max(pKcal + fKcal + cKcal, 1);
  const pPct = Math.round((pKcal / macroTotalKcal) * 100);
  const fPct = Math.round((fKcal / macroTotalKcal) * 100);
  const cPct = Math.max(0, 100 - pPct - fPct);

  return (
    <View style={{ gap: 12 }}>
      {!metrics.is_complete ? (
        <Notice kind="info">
          Hồ sơ còn thiếu{" "}
          <Text style={{ fontWeight: "700" }}>{missingFieldsText(metrics.missing_fields)}</Text> nên chưa tính được
          BMI, BMR, TDEE. <LinkText onPress={openOnboarding}>Thiết lập hồ sơ ngay →</LinkText>
        </Notice>
      ) : (
        <>
          {/* Hàng 1: BMI & BMR */}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View
              style={{
                flex: 1,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: colors.line,
                backgroundColor: colors.canvas,
                padding: 12,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>
                  BMI
                </Text>
                {activeCategory ? (
                  <View style={{ borderRadius: 999, backgroundColor: activeBadge.bg, paddingHorizontal: 8, paddingVertical: 2 }}>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: activeBadge.fg }}>{activeCategory}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ fontSize: 22, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] }}>
                {metrics.bmi !== null ? formatNumber(metrics.bmi, 1) : "—"}
                <Text style={{ fontSize: 11, fontWeight: "500", color: colors.muted }}> kg/m²</Text>
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted, lineHeight: 15 }}>
                WPRO: <Text style={{ fontWeight: "700", color: colors.text }}>{metrics.bmi_asia_category}</Text>
                {" · "}WHO: <Text style={{ fontWeight: "700", color: colors.text }}>{metrics.bmi_category}</Text>
              </Text>
            </View>

            <View
              style={{
                flex: 1,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: colors.line,
                backgroundColor: colors.canvas,
                padding: 12,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>
                  BMR (Cơ bản)
                </Text>
                <Ionicons name="pulse-outline" size={16} color={colors.carb} />
              </View>
              <Text style={{ fontSize: 22, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] }}>
                {metrics.bmr !== null ? formatNumber(metrics.bmr, 0) : "—"}
                <Text style={{ fontSize: 11, fontWeight: "500", color: colors.muted }}> kcal/ngày</Text>
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted, lineHeight: 15 }}>
                Nghỉ ngơi (Mifflin-St Jeor, 1990)
              </Text>
            </View>
          </View>

          {/* Hàng 2: TDEE & Calo mục tiêu */}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View
              style={{
                flex: 1,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: colors.line,
                backgroundColor: colors.canvas,
                padding: 12,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>
                  TDEE (Duy trì)
                </Text>
                <Ionicons name="flame-outline" size={16} color={colors.fat} />
              </View>
              <Text style={{ fontSize: 22, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] }}>
                {metrics.tdee !== null ? formatNumber(metrics.tdee, 0) : "—"}
                <Text style={{ fontSize: 11, fontWeight: "500", color: colors.muted }}> kcal/ngày</Text>
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted, lineHeight: 15 }}>BMR × Hệ số vận động PAL</Text>
            </View>

            <View
              style={{
                flex: 1,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#dcd2fc",
                backgroundColor: "#f7f4ff",
                padding: 12,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.calo, textTransform: "uppercase" }}>
                  Mục tiêu
                </Text>
                {metrics.calorie_floor_applied ? (
                  <View style={{ borderRadius: 999, backgroundColor: colors.warnBg, paddingHorizontal: 6, paddingVertical: 2 }}>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: colors.warnText }}>Sàn an toàn</Text>
                  </View>
                ) : (
                  <Ionicons name="sparkles-outline" size={15} color={colors.calo} />
                )}
              </View>
              <Text style={{ fontSize: 22, fontWeight: "800", color: colors.calo, fontVariant: ["tabular-nums"] }}>
                {metrics.target_calories !== null ? formatNumber(metrics.target_calories, 0) : "—"}
                <Text style={{ fontSize: 11, fontWeight: "500", color: colors.muted }}> kcal/ngày</Text>
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted, lineHeight: 15 }}>
                {metrics.calorie_floor_applied
                  ? "Đã áp dụng sàn tối thiểu NIDDK"
                  : "Ngưỡng sàn ≥1.200 / ≥1.500 kcal"}
              </Text>
            </View>
          </View>

          {/* Thang đo BMI trực quan */}
          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.canvas,
              padding: 12,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Thang phân loại BMI</Text>
              <View
                style={{
                  flexDirection: "row",
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.white,
                  padding: 2,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setBmiStandard("asia")}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 999,
                    backgroundColor: bmiStandard === "asia" ? colors.brandMid : "transparent",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: bmiStandard === "asia" ? "#ffffff" : colors.muted,
                    }}
                  >
                    Châu Á (VN)
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setBmiStandard("global")}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 999,
                    backgroundColor: bmiStandard === "global" ? colors.calo : "transparent",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: bmiStandard === "global" ? "#ffffff" : colors.muted,
                    }}
                  >
                    Quốc tế
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={{ paddingTop: 22, paddingBottom: 4, position: "relative" }}>
              {metrics.bmi !== null ? (
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    left: `${bmiMarkerPct(metrics.bmi)}%`,
                    transform: [{ translateX: -18 }],
                    width: 36,
                    alignItems: "center",
                  }}
                >
                  <View style={{ backgroundColor: colors.text, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
                    <Text style={{ color: "#ffffff", fontSize: 10, fontWeight: "800" }}>
                      {formatNumber(metrics.bmi, 1)}
                    </Text>
                  </View>
                  <View style={{ width: 2, height: 6, backgroundColor: colors.text }} />
                </View>
              ) : null}

              <View style={{ flexDirection: "row", height: 12, borderRadius: 999, overflow: "hidden" }}>
                {bands.map((b) => (
                  <View
                    key={b.label}
                    style={{
                      width: `${((b.max - b.min) / scaleSpan) * 100}%`,
                      height: "100%",
                      backgroundColor: b.color,
                    }}
                  />
                ))}
              </View>
            </View>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {bands.map((b) => (
                <View key={b.label} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: b.color }} />
                  <Text style={{ fontSize: 11, fontWeight: "600", color: colors.text }}>{b.label}</Text>
                  <Text style={{ fontSize: 11, color: colors.muted }}>({b.range})</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Phân bổ Macro */}
          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.canvas,
              padding: 12,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Phân bổ Macro mục tiêu</Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>IOM AMDR & Atwater 4–9–4</Text>
            </View>

            <View style={{ flexDirection: "row", height: 12, borderRadius: 999, overflow: "hidden", backgroundColor: colors.track }}>
              <View style={{ width: `${pPct}%`, backgroundColor: colors.protein }} />
              <View style={{ width: `${fPct}%`, backgroundColor: colors.fat }} />
              <View style={{ width: `${cPct}%`, backgroundColor: colors.carb }} />
            </View>

            <View style={{ flexDirection: "row", gap: 8 }}>
              {[
                { label: "Đạm", grams: metrics.protein_g, pct: pPct, color: colors.protein },
                { label: "Béo", grams: metrics.fat_g, pct: fPct, color: colors.fat },
                { label: "Carb", grams: metrics.carb_g, pct: cPct, color: colors.carb },
              ].map((m) => (
                <View
                  key={m.label}
                  style={{
                    flex: 1,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: colors.line,
                    backgroundColor: colors.white,
                    padding: 8,
                    gap: 3,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: m.color }} />
                    <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>{m.label}</Text>
                  </View>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] }}>
                    {m.grams ?? "—"}g <Text style={{ fontSize: 10, fontWeight: "500", color: colors.muted }}>({m.pct}%)</Text>
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </>
      )}

      {/* Nút xem căn cứ khoa học */}
      {metrics.references.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowRefs((v) => !v)}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: showRefs ? colors.calo : colors.line,
                backgroundColor: showRefs ? "#f7f4ff" : colors.canvas,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="book-outline" size={16} color={colors.calo} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
                {showRefs ? "Ẩn căn cứ tài liệu" : `Xem ${metrics.references.length} căn cứ tài liệu y khoa`}
              </Text>
            </View>
            <Ionicons name={showRefs ? "chevron-up" : "chevron-down"} size={16} color={colors.calo} />
          </Pressable>

          {showRefs ? (
            <View style={{ gap: 8 }}>
              {metrics.references.map((ref) => {
                const safeUrl = safeHttpUrl(ref.url);
                return (
                  <View
                    key={ref.key}
                    style={{
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: colors.line,
                      backgroundColor: colors.canvas,
                      padding: 12,
                      gap: 4,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.text }}>{ref.metric}</Text>
                      {safeUrl ? (
                        <Pressable
                          accessibilityRole="link"
                          onPress={() => void Linking.openURL(safeUrl)}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                            borderRadius: 999,
                            backgroundColor: "#efeaff",
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                          }}
                        >
                          <Text style={{ fontSize: 10, fontWeight: "700", color: colors.calo }}>{ref.identifier}</Text>
                          <Ionicons name="open-outline" size={11} color={colors.calo} />
                        </Pressable>
                      ) : (
                        <View style={{ borderRadius: 999, backgroundColor: colors.surfaceMuted, paddingHorizontal: 8, paddingVertical: 3 }}>
                          <Text style={{ fontSize: 10, fontWeight: "700", color: colors.muted }}>{ref.identifier}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: colors.brand }}>{ref.formula}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>
                      <Text style={{ fontWeight: "700", color: colors.text }}>
                        {ref.authors_org} ({ref.year})
                      </Text>{" "}
                      — {ref.source_title}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted, lineHeight: 16 }}>{ref.notes}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
