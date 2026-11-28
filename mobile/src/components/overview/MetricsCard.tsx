/**
 * Thẻ "Chỉ số cơ thể" (bản native của frontend/src/components/dashboard/MetricsCard.tsx): BMI (nhãn WHO và nhãn
 * châu Á – Thái Bình Dương), BMR, TDEE, calo mục tiêu, macro, kèm căn cứ tài liệu (bấm "Xem căn cứ" mới mở).
 * Số liệu lấy nguyên từ GET /profile/metrics. Ý tưởng thẻ và nội dung căn cứ lấy từ Coxiety/FitAiHelper@f097112
 * (HealthMetricsCard của Hai Dong Nguyen). Liên kết chỉ mở khi qua safeHttpUrl.
 */
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";

import { formatNumber, type HealthMetricReference, type ProfileMetrics } from "@/api/types/progress";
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
          <Text style={styles.text}>
            Macro mục tiêu mỗi ngày: protein <Text style={{ fontWeight: "700" }}>{num(m.protein_g, 0)} g</Text> · chất
            béo <Text style={{ fontWeight: "700" }}>{num(m.fat_g, 0)} g</Text> · carb{" "}
            <Text style={{ fontWeight: "700" }}>{num(m.carb_g, 0)} g</Text>.
          </Text>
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
