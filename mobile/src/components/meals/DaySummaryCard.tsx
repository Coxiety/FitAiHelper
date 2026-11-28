/** Tóm tắt ngày (khớp màu 4 macro của TodayCard trên web: Calo tím, Đạm xanh ngọc, Béo cam, Carb xanh dương). */
import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";

import { formatValue, type DailySummary, type MacroValues } from "@/api/types/meals";
import { colors, LinkText, Notice, styles } from "@/components/ui";
import { openOnboarding } from "@/lib/navigation";
import { missingFieldsText } from "@/lib/profileFields";

const MACROS: {
  key: keyof MacroValues;
  label: string;
  unit: string;
  color: string;
  tintBg: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "energy_kcal", label: "Năng lượng (Calo)", unit: "kcal", color: colors.calo, tintBg: "#f2eeff", icon: "flame-outline" },
  { key: "protein_g", label: "Chất đạm (Protein)", unit: "g", color: colors.protein, tintBg: "#e8f8f0", icon: "fitness-outline" },
  { key: "fat_g", label: "Chất béo (Fat)", unit: "g", color: colors.fat, tintBg: "#fdf3e7", icon: "water-outline" },
  { key: "carb_g", label: "Tinh bột (Carb)", unit: "g", color: colors.carb, tintBg: "#e8f6fb", icon: "leaf-outline" },
];

const NUTRIENT_NAMES: Record<string, string> = {
  energy_kcal: "năng lượng",
  protein_g: "protein",
  fat_g: "chất béo",
  carb_g: "carb",
  fiber_g: "xơ",
};

export function DaySummaryCard({ summary, title = "Dinh dưỡng hôm nay" }: { summary: DailySummary; title?: string }) {
  const missing = Object.entries(summary.missing_by_nutrient)
    .map(([k, n]) => `${NUTRIENT_NAMES[k] ?? k}: ${n} mục`)
    .join(", ");
  const withTarget = summary.is_complete && summary.target && summary.remaining;

  return (
    <View style={styles.card}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
        }}
      >
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 12,
            backgroundColor: "#f2eeff",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="restaurant-outline" size={18} color={colors.calo} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.muted}>Tổng hợp năng lượng và 3 nhóm đa lượng</Text>
        </View>
      </View>

      {summary.incomplete_totals && (
        <Notice kind="warn">
          Tổng chưa đủ: {summary.incomplete_entries} mục thiếu số liệu{missing ? ` (${missing})` : ""}. Tổng chỉ cộng
          các mục có số liệu.
        </Notice>
      )}

      <View style={{ gap: 10, marginTop: 4 }}>
        {MACROS.map(({ key, label, unit, color, tintBg, icon }) => {
          const eaten = summary.eaten[key];
          if (!withTarget) {
            return (
              <View
                key={key}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 14,
                  backgroundColor: colors.canvas,
                  borderWidth: 1,
                  borderColor: colors.line,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      backgroundColor: tintBg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name={icon} size={15} color={color} />
                  </View>
                  <Text style={[styles.text, { fontWeight: "600" }]}>{label}</Text>
                </View>
                <Text style={[styles.title, { color, fontVariant: ["tabular-nums"] }]}>
                  {formatValue(eaten, unit)}
                </Text>
              </View>
            );
          }
          const target = summary.target![key];
          const remaining = summary.remaining![key];
          const pct = target > 0 ? Math.min(100, (eaten / target) * 100) : 0;
          const over = target > 0 && remaining < 0;
          return (
            <View
              key={key}
              style={{
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 14,
                backgroundColor: colors.canvas,
                borderWidth: 1,
                borderColor: colors.line,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 8,
                      backgroundColor: tintBg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name={icon} size={14} color={color} />
                  </View>
                  <Text style={[styles.text, { fontWeight: "600" }]}>{label}</Text>
                </View>
                <Text style={[styles.text, { fontVariant: ["tabular-nums"] }]}>
                  <Text style={{ fontWeight: "700", color }}>{formatValue(eaten, unit)}</Text>
                  <Text style={styles.muted}> / {formatValue(target, unit)}</Text>
                </Text>
              </View>
              <View
                accessibilityRole="progressbar"
                accessibilityLabel={label}
                accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
                style={{ height: 8, borderRadius: 999, backgroundColor: colors.track, overflow: "hidden" }}
              >
                <View
                  style={{
                    width: `${pct}%`,
                    height: "100%",
                    borderRadius: 999,
                    backgroundColor: over ? colors.over : color,
                  }}
                />
              </View>
              <Text style={[styles.muted, { fontSize: 12 }, over && { color: colors.warnText, fontWeight: "600" }]}>
                {over ? `Vượt ${formatValue(-remaining, unit)}` : `Còn lại ${formatValue(remaining, unit)}`}
              </Text>
            </View>
          );
        })}
      </View>

      {!withTarget && (
        <Notice kind="info">
          Hồ sơ chưa đủ thông tin
          {summary.missing_fields.length > 0 ? ` (${missingFieldsText(summary.missing_fields)})` : ""} nên chưa so
          được với mục tiêu. <LinkText onPress={openOnboarding}>Hoàn tất hồ sơ</LinkText> để so với mục tiêu calo
          và macro của bạn.
        </Notice>
      )}
      <Text style={[styles.muted, { fontSize: 12 }]}>{summary.carb_note}</Text>
    </View>
  );
}
