/**
 * Hình nhân giải phẫu Mặt trước + Mặt sau hiển thị nhóm cơ chính & cơ phụ (react-native-svg).
 */
import { StyleSheet, Text, View } from "react-native";
import Svg, { Ellipse, Line, Path, Text as SvgText } from "react-native-svg";

import { extraPalette, MUSCLE_GROUP_LABELS, type MuscleGroupCode } from "@/api/training-extras";
import { colors } from "@/components/ui";

interface MuscleBodyMapProps {
  primaryMuscles: MuscleGroupCode[];
  secondaryMuscles?: MuscleGroupCode[];
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

const PRIMARY_FILL = "#dc2626";
const PRIMARY_STROKE = "#991b1b";
const SECONDARY_FILL = "#f59e0b";
const SECONDARY_STROKE = "#b45309";
const IDLE_FILL = "#d6d3d1";
const IDLE_STROKE = "#a8a29e";
const BODY_BASE_FILL = "#e7e5e4";

export function MuscleBodyMap({
  primaryMuscles,
  secondaryMuscles = [],
  title = "Bản đồ nhóm cơ tác động",
  subtitle,
  compact = false,
}: MuscleBodyMapProps) {
  const primarySet = new Set<MuscleGroupCode>(primaryMuscles);
  const secondarySet = new Set<MuscleGroupCode>(secondaryMuscles.filter((m) => !primarySet.has(m)));

  const styleFor = (muscle: MuscleGroupCode) => {
    if (primarySet.has(muscle)) {
      return { fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, fillOpacity: 0.9, strokeWidth: 1.2 };
    }
    if (secondarySet.has(muscle)) {
      return { fill: SECONDARY_FILL, stroke: SECONDARY_STROKE, fillOpacity: 0.82, strokeWidth: 1.1 };
    }
    return { fill: IDLE_FILL, stroke: IDLE_STROKE, fillOpacity: 0.95, strokeWidth: 0.85 };
  };

  const activeOrdered = [
    ...primaryMuscles.filter((m, idx, arr) => arr.indexOf(m) === idx),
    ...secondaryMuscles.filter((m, idx, arr) => !primarySet.has(m) && arr.indexOf(m) === idx),
  ];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: PRIMARY_FILL }]} />
            <Text style={styles.legendText}>Cơ chính</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: SECONDARY_FILL }]} />
            <Text style={styles.legendText}>Cơ phụ</Text>
          </View>
        </View>
      </View>

      <View style={styles.svgWrap}>
        <Svg
          width={compact ? 250 : 300}
          height={compact ? 196 : 238}
          viewBox="0 0 360 286"
        >
          <SvgText x="90" y="14" textAnchor="middle" fontSize="10" fontWeight="700" fill="#57534e">
            MẶT TRƯỚC
          </SvgText>
          <SvgText x="270" y="14" textAnchor="middle" fontSize="10" fontWeight="700" fill="#57534e">
            MẶT SAU
          </SvgText>

          {/* MẶT TRƯỚC */}
          <Ellipse cx="90" cy="36" rx="11.5" ry="14" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.9" />
          <Path d="M83,49 L81,59 L99,59 L97,49 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />

          <Path d="M63,62 Q52,66 52,82 L63,80 L68,64 Z" {...styleFor("shoulders")} />
          <Path d="M117,62 Q128,66 128,82 L117,80 L112,64 Z" {...styleFor("shoulders")} />

          <Path d="M68,64 Q79,61 89,67 L89,87 Q75,89 65,82 Z" {...styleFor("chest")} />
          <Path d="M112,64 Q101,61 91,67 L91,87 Q105,89 115,82 Z" {...styleFor("chest")} />

          <Path d="M53,83 L63,82 L61,110 L50,108 Z" {...styleFor("biceps")} />
          <Path d="M127,83 L117,82 L119,110 L130,108 Z" {...styleFor("biceps")} />

          <Path d="M50,111 L61,112 L53,142 L43,139 Z" {...styleFor("forearms")} />
          <Path d="M130,111 L119,112 L127,142 L137,139 Z" {...styleFor("forearms")} />
          <Path d="M43,141 L52,143 L48,156 L38,153 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M137,141 L128,143 L132,156 L142,153 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />

          <Path d="M72,88 L108,88 L105,137 Q90,145 75,137 Z" {...styleFor("abs")} />
          <Line x1="90" y1="89" x2="90" y2="139" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1" />
          <Line x1="76" y1="103" x2="104" y2="103" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="0.9" />
          <Line x1="76" y1="118" x2="104" y2="118" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="0.9" />

          <Path d="M71,137 Q90,148 109,137 L111,152 Q90,162 69,152 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />

          <Path d="M69,149 L88,157 L85,204 Q74,207 68,198 L65,168 Z" {...styleFor("quads")} />
          <Path d="M111,149 L92,157 L95,204 Q106,207 112,198 L115,168 Z" {...styleFor("quads")} />

          <Path d="M70,204 L85,205 L84,215 L71,215 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M95,205 L110,204 L109,215 L96,215 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M70,216 L84,216 L81,258 L71,258 Z" {...styleFor("calves")} />
          <Path d="M96,216 L110,216 L109,258 L99,258 Z" {...styleFor("calves")} />

          <Path d="M71,259 L81,259 L80,273 L66,273 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M99,259 L109,259 L114,273 L100,273 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />

          {/* MẶT SAU */}
          <Ellipse cx="270" cy="36" rx="11.5" ry="14" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.9" />
          <Path d="M263,49 L261,59 L279,59 L277,49 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />

          <Path d="M243,62 Q232,66 232,82 L243,80 L248,64 Z" {...styleFor("shoulders")} />
          <Path d="M297,62 Q308,66 308,82 L297,80 L292,64 Z" {...styleFor("shoulders")} />

          <Path d="M261,58 L279,58 L292,66 L284,117 L270,104 L256,117 L248,66 Z" {...styleFor("upper_back")} />

          <Path d="M233,83 L243,82 L241,110 L230,108 Z" {...styleFor("triceps")} />
          <Path d="M307,83 L297,82 L299,110 L310,108 Z" {...styleFor("triceps")} />

          <Path d="M230,111 L241,112 L233,142 L223,139 Z" {...styleFor("forearms")} />
          <Path d="M310,111 L299,112 L307,142 L317,139 Z" {...styleFor("forearms")} />
          <Path d="M223,141 L232,143 L228,156 L218,153 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M317,141 L308,143 L312,156 L322,153 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />

          <Path d="M256,104 L270,98 L284,104 L286,133 L254,133 Z" {...styleFor("lower_back")} />

          <Path d="M249,134 Q260,130 270,138 L269,164 Q252,166 247,152 Z" {...styleFor("glutes")} />
          <Path d="M291,134 Q280,130 270,138 L271,164 Q288,166 293,152 Z" {...styleFor("glutes")} />

          <Path d="M249,163 L268,165 L265,206 L248,202 Z" {...styleFor("hamstrings")} />
          <Path d="M291,163 L272,165 L275,206 L292,202 Z" {...styleFor("hamstrings")} />

          <Path d="M250,206 L265,207 L264,215 L251,215 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M275,207 L290,206 L289,215 L276,215 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M249,216 L265,216 L262,258 L251,258 Z" {...styleFor("calves")} />
          <Path d="M275,216 L291,216 L289,258 L278,258 Z" {...styleFor("calves")} />

          <Path d="M251,259 L262,259 L261,273 L247,273 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
          <Path d="M278,259 L289,259 L293,273 L279,273 Z" fill={BODY_BASE_FILL} stroke={IDLE_STROKE} strokeWidth="0.8" />
        </Svg>
      </View>

      {activeOrdered.length > 0 ? (
        <View style={styles.pillWrap}>
          {activeOrdered.map((code) => {
            const isPrimary = primarySet.has(code);
            return (
              <View
                key={code}
                style={[styles.pill, isPrimary ? styles.pillPrimary : styles.pillSecondary]}
              >
                <Text style={[styles.pillText, isPrimary ? styles.pillTextPrimary : styles.pillTextSecondary]}>
                  {MUSCLE_GROUP_LABELS[code] ?? code}
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.emptyHint}>Chọn ít nhất 1 bài tập để xem nhóm cơ tác động.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: extraPalette.canvas,
    padding: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    color: colors.muted,
  },
  svgWrap: {
    alignItems: "center",
    marginTop: 8,
  },
  pillWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  pill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pillPrimary: {
    borderColor: "#fca5a5",
    backgroundColor: "#fef2f2",
  },
  pillSecondary: {
    borderColor: "#fcd34d",
    backgroundColor: "#fffbeb",
  },
  pillText: {
    fontSize: 11,
    fontWeight: "600",
  },
  pillTextPrimary: {
    color: "#b91c1c",
  },
  pillTextSecondary: {
    color: "#b45309",
  },
  emptyHint: {
    marginTop: 6,
    textAlign: "center",
    fontSize: 11,
    color: colors.muted,
  },
});
