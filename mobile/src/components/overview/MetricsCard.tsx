/**
 * Thẻ "Chỉ số cơ thể" (bản native của frontend/src/components/dashboard/MetricsCard.tsx): BMI (nhãn WHO và nhãn
 * châu Á – Thái Bình Dương), BMR, TDEE, calo mục tiêu, macro, kèm căn cứ tài liệu (bấm "Xem căn cứ" mới mở).
 * Số liệu lấy nguyên từ GET /profile/metrics. Ý tưởng thẻ và nội dung căn cứ lấy từ Coxiety/FitAiHelper@f097112
 * (HealthMetricsCard của Hai Dong Nguyen). Liên kết chỉ mở khi qua safeHttpUrl.
 */
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";

import {
  ATWATER,
  activeBmiBand,
  bmiBandRange,
  bmiBandWidths,
  bmiMarkerPct,
  formatNumber,
  macroSplit,
  type BmiLevel,
  type BmiScaleKey,
  type HealthMetricReference,
  type ProfileMetrics,
} from "@/api/types/progress";
import { ProfileNotice } from "@/components/overview/cards";
import { colors, styles } from "@/components/ui";
import { safeHttpUrl } from "@/lib/markdown";

const num = (v: number | null, digits: number) => (v === null ? "—" : formatNumber(v, digits));

function Stat({ label, value, unit, note }: { label: string; value: string; unit: string; note?: string }) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: "45%",
        borderWidth: 1,
        borderColor: "#e5e7eb",
        borderRadius: 10,
        backgroundColor: colors.bg,
        padding: 10,
        gap: 2,
      }}
    >
      <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>{label}</Text>
      <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>
        {value} <Text style={[styles.muted, { fontSize: 12 }]}>{unit}</Text>
      </Text>
      {note ? <Text style={[styles.muted, { fontSize: 12 }]}>{note}</Text> : null}
    </View>
  );
}

function ReferenceItem({ r }: { r: HealthMetricReference }) {
  const href = safeHttpUrl(r.url);
  return (
    <View style={{ borderWidth: 1, borderColor: "#e5e7eb", borderRadius: 10, backgroundColor: colors.bg, padding: 10, gap: 3 }}>
      <Text style={[styles.text, { fontWeight: "700", color: colors.text }]}>{r.metric}</Text>
      <Text style={styles.text}>{r.formula}</Text>
      <Text style={styles.muted}>
        {r.authors_org} ({r.year}) — <Text style={{ fontStyle: "italic" }}>{r.source_title}</Text>
      </Text>
      {href ? (
        <Text
          accessibilityRole="link"
          accessibilityHint="Mở trong trình duyệt"
          onPress={() => void Linking.openURL(href).catch(() => {})}
          style={styles.link}
        >
          {r.identifier} ↗
        </Text>
      ) : (
        <Text style={styles.muted}>{r.identifier}</Text>
      )}
      <Text style={[styles.muted, { fontSize: 12 }]}>{r.notes}</Text>
    </View>
  );
}

const LEVEL_COLOR: Record<BmiLevel, string> = {
  under: colors.bmiUnder,
  normal: colors.bmiNormal,
  risk: colors.bmiRisk,
  high: colors.bmiHigh,
};

const blockStyle = {
  borderWidth: 1,
  borderColor: "#e5e7eb",
  borderRadius: 10,
  backgroundColor: colors.bg,
  padding: 10,
  gap: 8,
} as const;

function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

const SCALE_OPTIONS: { key: BmiScaleKey; label: string }[] = [
  { key: "asia", label: "Châu Á (VN)" },
  { key: "global", label: "Quốc tế" },
];

/** Thang phân loại BMI: ngưỡng từ API (bmi_scales); mức đang có lấy theo nhãn API (khớp huy hiệu và thang). */
function BmiScaleBlock({ m }: { m: ProfileMetrics }) {
  const [scaleKey, setScaleKey] = useState<BmiScaleKey>("asia");
  const scale = m.bmi_scales.find((s) => s.key === scaleKey) ?? null;
  const band = scale ? activeBmiBand(scale, m.bmi, scaleKey === "asia" ? m.bmi_asia_category : m.bmi_category) : null;
  return (
    <View style={blockStyle}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Text style={[styles.text, { fontWeight: "700" }]}>Thang phân loại BMI</Text>
        <View style={{ flexDirection: "row", gap: 4 }} accessibilityRole="radiogroup">
          {SCALE_OPTIONS.map((o) => {
            const on = o.key === scaleKey;
            return (
              <Pressable
                key={o.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setScaleKey(o.key)}
                hitSlop={4}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 8,
                  backgroundColor: on ? colors.brand : "#f3f4f6",
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: on ? colors.white : "#374151" }}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {!scale || m.bmi === null ? (
        <Text style={styles.muted}>Chưa đủ dữ liệu để vẽ thang BMI.</Text>
      ) : (
        <>
          {band ? (
            <View
              style={{
                alignSelf: "flex-start",
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderWidth: 1,
                borderColor: LEVEL_COLOR[band.level],
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 3,
                backgroundColor: colors.white,
              }}
            >
              <Dot color={LEVEL_COLOR[band.level]} size={8} />
              <Text style={{ fontSize: 12, fontWeight: "600", color: colors.text }}>
                BMI {num(m.bmi, 1)} · {band.label}
              </Text>
            </View>
          ) : null}
          <View
            accessible
            accessibilityLabel={`Thang BMI ${scale.name}: BMI ${num(m.bmi, 1)}${
              band ? `, mức ${band.label} (${bmiBandRange(band)})` : ""
            }`}
            style={{ paddingTop: 6 }}
          >
            <View style={{ flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden" }}>
              {scale.bands.map((b, i) => (
                <View
                  key={b.level}
                  style={{
                    width: `${bmiBandWidths(scale)[i]}%`,
                    backgroundColor: LEVEL_COLOR[b.level],
                    opacity: b.level === band?.level ? 1 : 0.6,
                  }}
                />
              ))}
            </View>
            {/* Chấm đánh dấu BMI hiện tại: vạch đậm cắt ngang thang */}
            <View
              style={{
                position: "absolute",
                top: 0,
                bottom: -4,
                left: `${bmiMarkerPct(m.bmi)}%`,
                width: 4,
                marginLeft: -2,
                borderRadius: 2,
                backgroundColor: colors.text,
                borderWidth: 1,
                borderColor: colors.white,
              }}
            />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 4 }}>
            {scale.bands.map((b) => (
              <View key={b.level} style={{ flexBasis: "50%", flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Dot color={LEVEL_COLOR[b.level]} />
                <Text style={{ fontSize: 12, color: colors.text, fontWeight: b.level === band?.level ? "700" : "400" }}>
                  {b.label} <Text style={{ color: colors.muted, fontWeight: "400" }}>({bmiBandRange(b)})</Text>
                </Text>
              </View>
            ))}
          </View>
          <Text style={[styles.muted, { fontSize: 12 }]}>Thang vẽ từ BMI 14 đến 35; ngoài khoảng này vạch nằm ở mép.</Text>
        </>
      )}
    </View>
  );
}

const MACRO_ROWS = [
  { key: "protein", label: "Protein", color: colors.macroProtein },
  { key: "fat", label: "Chất béo", color: colors.macroFat },
  { key: "carb", label: "Carb", color: colors.macroCarb },
] as const;

/** Phân bổ macro mục tiêu: gam từ API, % trên tổng kcal của 3 chất (Atwater 4-9-4). */
function MacroBlock({ m }: { m: ProfileMetrics }) {
  const split = macroSplit(m.protein_g, m.fat_g, m.carb_g);
  const diff = split && m.target_calories !== null ? split.totalKcal - m.target_calories : 0;
  return (
    <View style={blockStyle}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Text style={[styles.text, { fontWeight: "700" }]}>Phân bổ macro mục tiêu</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>
          Atwater {ATWATER.protein}-{ATWATER.fat}-{ATWATER.carb} kcal/g
        </Text>
      </View>
      {!split ? (
        <Text style={styles.muted}>Chưa đủ dữ liệu để chia macro.</Text>
      ) : (
        <>
          <View
            accessible
            accessibilityLabel={`Protein ${split.protein.pct}%, chất béo ${split.fat.pct}%, carb ${split.carb.pct}% calo`}
            style={{ flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: colors.track }}
          >
            {MACRO_ROWS.map((r) => (
              <View key={r.key} style={{ width: `${split[r.key].pct}%`, backgroundColor: r.color }} />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {MACRO_ROWS.map((r) => (
              <View
                key={r.key}
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  borderRadius: 8,
                  backgroundColor: colors.white,
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  gap: 2,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Dot color={r.color} />
                  <Text style={[styles.muted, { fontSize: 12 }]}>{r.label}</Text>
                </View>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] }}>
                  {formatNumber(split[r.key].grams, 0)} g{" "}
                  <Text style={{ fontSize: 12, fontWeight: "500", color: colors.muted }}>· {split[r.key].pct}%</Text>
                </Text>
              </View>
            ))}
          </View>
          <Text style={[styles.muted, { fontSize: 12 }]}>
            % tính trên tổng {formatNumber(split.totalKcal, 0)} kcal của 3 chất (protein ×{ATWATER.protein}, béo ×
            {ATWATER.fat}, carb ×{ATWATER.carb} kcal/g).
            {diff !== 0 && m.target_calories !== null
              ? ` Calo mục tiêu ${formatNumber(m.target_calories, 0)} kcal; lệch ${formatNumber(Math.abs(diff), 0)} kcal do làm tròn số gam.`
              : ""}
          </Text>
        </>
      )}
    </View>
  );
}

export function MetricsBody({ metrics: m }: { metrics: ProfileMetrics }) {
  const [showRefs, setShowRefs] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.muted}>Tính theo công thức từ hồ sơ, không do AI ước lượng</Text>
      {!m.is_complete ? (
        <ProfileNotice missing={m.missing_fields} />
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Stat
              label="BMI"
              value={num(m.bmi, 1)}
              unit="kg/m²"
              note={`WHO: ${m.bmi_category ?? "—"}\nChâu Á – TBD: ${m.bmi_asia_category ?? "—"}`}
            />
            <Stat label="BMR" value={num(m.bmr, 0)} unit="kcal/ngày" note="Mifflin-St Jeor" />
            <Stat label="TDEE" value={num(m.tdee, 0)} unit="kcal/ngày" note="BMR × hệ số vận động" />
            <Stat
              label="Calo mục tiêu"
              value={num(m.target_calories, 0)}
              unit="kcal/ngày"
              note={m.calorie_floor_applied ? "Đã nâng lên mức calo tối thiểu" : undefined}
            />
          </View>
          <BmiScaleBlock m={m} />
          <MacroBlock m={m} />
          <Text style={[styles.muted, { fontSize: 12 }]}>
            Nhãn châu Á – Thái Bình Dương chỉ là mức tham khảo về nguy cơ cho người châu Á, không phải chẩn đoán.
          </Text>
        </>
      )}
      {m.references.length > 0 ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showRefs }}
            onPress={() => setShowRefs((v) => !v)}
            hitSlop={6}
            style={({ pressed }) => [{ alignSelf: "flex-start", paddingVertical: 4 }, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.link}>{showRefs ? "Ẩn căn cứ ▴" : `Xem căn cứ (${m.references.length}) ▾`}</Text>
          </Pressable>
          {showRefs ? (
            <View style={{ gap: 8 }}>
              {m.references.map((r) => (
                <ReferenceItem key={r.key} r={r} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
