/**
 * Sơ đồ Vòng Tròn 4 Cánh Hoa Dinh Dưỡng Hôm Nay (giống TodayCard trên Web),
 * nâng cấp hiệu ứng từng cánh hoa như một ly nước thủy tinh đầy từ từ theo % đã ăn.
 */
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect } from "react-native-svg";

import { type DailySummary, type MacroValues } from "@/api/types/meals";
import { colors, LinkText, Notice, styles } from "@/components/ui";
import { fullDate } from "@/lib/dates";
import { openOnboarding } from "@/lib/navigation";
import { missingFieldsText } from "@/lib/profileFields";

interface MacroPetalConfig {
  key: keyof MacroValues;
  shortLabel: string;
  label: string;
  unit: string;
  color: string;
  liquidLight: string;
  liquidDeep: string;
  flipX: boolean;
  flipY: boolean;
  align: "left" | "right";
  icon: keyof typeof Ionicons.glyphMap;
}

const PETALS: MacroPetalConfig[] = [
  {
    key: "energy_kcal",
    shortLabel: "Năng lượng (Calo)",
    label: "NĂNG LƯỢNG (CALO)",
    unit: "kcal",
    color: colors.calo,
    liquidLight: "#a78bfa",
    liquidDeep: "#7c5ce6",
    flipX: false,
    flipY: false,
    align: "left",
    icon: "flame",
  },
  {
    key: "protein_g",
    shortLabel: "Chất đạm (Protein)",
    label: "CHẤT ĐẠM (PROTEIN)",
    unit: "g",
    color: colors.protein,
    liquidLight: "#5eead4",
    liquidDeep: "#2ebd85",
    flipX: true,
    flipY: false,
    align: "right",
    icon: "fitness",
  },
  {
    key: "fat_g",
    shortLabel: "Chất béo (Fat)",
    label: "CHẤT BÉO (FAT)",
    unit: "g",
    color: colors.fat,
    liquidLight: "#fbbf24",
    liquidDeep: "#d9822b",
    flipX: false,
    flipY: true,
    align: "left",
    icon: "water",
  },
  {
    key: "carb_g",
    shortLabel: "Tinh bột (Carb)",
    label: "TINH BỘT (CARB)",
    unit: "g",
    color: colors.carb,
    liquidLight: "#67e8f9",
    liquidDeep: "#1ca8d4",
    flipX: true,
    flipY: true,
    align: "right",
    icon: "leaf",
  },
];

/** Tạo SVG Path hình giọt nước 60x60 với 1 góc nhọn hướng vào tâm (lật theo flipX/flipY, không dùng transform trong ClipPath). */
function buildPetalPath(flipX: boolean, flipY: boolean): string {
  const x = (v: number) => (flipX ? 60 - v : v);
  const y = (v: number) => (flipY ? 60 - v : v);
  const sweep = flipX === flipY ? 1 : 0;
  // Bắt đầu trên đỉnh tròn, đi qua góc phải, cong về góc nhọn (x(56), y(56)), rồi nối tròn 2 góc còn lại
  return [
    `M ${x(30)} ${y(3)}`,
    `A 27 27 0 0 ${sweep} ${x(57)} ${y(30)}`,
    `L ${x(57)} ${y(50)}`,
    `Q ${x(57)} ${y(57)} ${x(50)} ${y(57)}`,
    `L ${x(30)} ${y(57)}`,
    `A 27 27 0 0 ${sweep} ${x(3)} ${y(30)}`,
    `A 27 27 0 0 ${sweep} ${x(30)} ${y(3)}`,
    "Z",
  ].join(" ");
}

/** Tạo đường sóng chất lỏng nằm ngang bên trong cánh hoa tại cao độ `topY`. */
function buildLiquidWavePath(topY: number, wavePhase: number, amplitude: number): string {
  const dy1 = Math.sin(wavePhase) * amplitude;
  const dy2 = Math.sin(wavePhase + Math.PI) * amplitude;
  return [
    `M -2 ${topY.toFixed(1)}`,
    `Q 15 ${(topY + dy1).toFixed(1)} 30 ${topY.toFixed(1)}`,
    `Q 45 ${(topY + dy2).toFixed(1)} 62 ${topY.toFixed(1)}`,
    `L 62 64 L -2 64 Z`,
  ].join(" ");
}

function GlassPetal({
  idSuffix,
  config,
  fillRatio,
  over,
  wavePhase,
}: {
  idSuffix: string;
  config: MacroPetalConfig;
  fillRatio: number; // 0..1 đã animate
  over: boolean;
  wavePhase: number;
}) {
  const path = buildPetalPath(config.flipX, config.flipY);
  const clipId = `petal-clip-${idSuffix}`;
  const clamped = Math.max(0, Math.min(1, fillRatio));
  const strokeColor = over ? "#d97706" : config.color;
  const deepFill = over ? "#f59e0b" : config.liquidDeep;
  const topSurface = over ? "#fcd34d" : config.liquidLight;

  // Mực nước chạy từ đáy y=56 lên đỉnh y=4
  const waterTopY = 56 - clamped * 52;
  const amp = clamped > 0.03 && clamped < 0.98 ? 2.4 : 0.7;
  const liquidPath = buildLiquidWavePath(waterTopY, wavePhase, amp);
  const bubbleY1 = Math.min(54, waterTopY + 12 + Math.sin(wavePhase * 0.7) * 3);
  const bubbleY2 = Math.min(55, waterTopY + 22 + Math.cos(wavePhase * 0.9) * 2.5);

  const iconFilled = clamped >= 0.56;

  return (
    <View style={{ width: 60, height: 60, alignItems: "center", justifyContent: "center" }}>
      <Svg width={60} height={60} viewBox="0 0 60 60" style={{ position: "absolute", inset: 0 }}>
        <Defs>
          <ClipPath id={clipId}>
            <Path d={path} />
          </ClipPath>
        </Defs>

        {/* Nền kính trong suốt của cánh hoa */}
        <Path d={path} fill="#fffaf8" />

        {/* Chất lỏng dâng lên từ đáy như cái ly */}
        <G clipPath={`url(#${clipId})`}>
          {clamped > 0.005 ? (
            <>
              <Path d={liquidPath} fill={deepFill} opacity={0.86} />
              {/* Mặt nước elip sáng giống thành ly nước */}
              <Ellipse
                cx={30}
                cy={waterTopY + 0.8}
                rx={28}
                ry={3.4}
                fill={topSurface}
                opacity={0.75}
              />
              {/* Bọt khí nhỏ trong nước khi mực nước đủ cao */}
              {clamped >= 0.2 ? (
                <>
                  <Circle cx={22} cy={bubbleY1} r={2} fill="#ffffff" opacity={0.6} />
                  <Circle cx={37} cy={bubbleY2} r={1.4} fill="#ffffff" opacity={0.55} />
                </>
              ) : null}
              {clamped >= 0.5 ? <Circle cx={31} cy={bubbleY1 - 4} r={1.2} fill="#ffffff" opacity={0.5} /> : null}
            </>
          ) : (
            /* Ly trống: vệt nước mờ cực mảnh ở đáy giữ cảm giác thủy tinh */
            <Rect x={0} y={55} width={60} height={5} fill={config.liquidLight} opacity={0.22} />
          )}

          {/* Vệt phản quang dọc thành ly thủy tinh */}
          <Path
            d={`M ${config.flipX ? 46 : 12} 14 Q ${config.flipX ? 48 : 10} 30 ${config.flipX ? 45 : 13} 44`}
            stroke="#ffffff"
            strokeWidth={2}
            strokeLinecap="round"
            fill="none"
            opacity={0.55}
          />
        </G>

        {/* Viền ngoài cánh hoa */}
        <Path d={path} fill="none" stroke={strokeColor} strokeWidth={2.4} />
      </Svg>

      {/* Icon macro đặt giữa cánh hoa */}
      <Ionicons
        name={config.icon}
        size={21}
        color={iconFilled ? "#ffffff" : strokeColor}
      />
    </View>
  );
}

export function TodayFlowerCard({
  summary,
  title,
  onPressCenter,
}: {
  summary: DailySummary;
  title?: string;
  onPressCenter: () => void;
}) {
  const hasLog = summary.entries_count > 0;
  const heading = title ?? `Hôm nay · ${fullDate(summary.date)}`;

  const targets: Record<keyof MacroValues, number> = {
    energy_kcal: 0,
    protein_g: 0,
    fat_g: 0,
    carb_g: 0,
  };
  for (const p of PETALS) {
    const rawTarget = summary.target?.[p.key];
    const target = typeof rawTarget === "number" && Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : null;
    const eaten = hasLog ? summary.eaten[p.key] : 0;
    targets[p.key] = target ? Math.min(1, Math.max(0, eaten / target)) : hasLog && eaten > 0 ? 0.35 : 0;
  }

  // Hiệu ứng nước dâng từ 0 lên mực thực tế trong ~900ms
  const [fillProgress, setFillProgress] = useState(0);
  const [wavePhase, setWavePhase] = useState(0);

  const anyFilled = PETALS.some((p) => targets[p.key] > 0.01);

  useEffect(() => {
    setFillProgress(0);
    const duration = 950;
    const start = Date.now();
    let rafId = 0;

    const step = () => {
      const elapsed = Date.now() - start;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setFillProgress(eased);
      if (t < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [summary.date, summary.entries_count, summary.eaten.energy_kcal, summary.eaten.protein_g]);

  // Sóng mặt nước nhấp nhô nhẹ khi đang có dữ liệu
  useEffect(() => {
    if (!anyFilled) return;
    let rafId = 0;
    let last = 0;
    const start = Date.now();
    const tick = () => {
      const now = Date.now();
      if (now - last >= 45) {
        last = now;
        setWavePhase(((now - start) / 1000) * 3.1);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [anyFilled]);

  const missing = Object.entries(summary.missing_by_nutrient)
    .map(([k, n]) => `${k}: ${n} mục`)
    .join(", ");

  const renderStatText = (p: MacroPetalConfig) => {
    const digits = p.unit === "kcal" ? 0 : 1;
    const eaten = summary.eaten[p.key];
    const rawTarget = summary.target?.[p.key];
    const target = typeof rawTarget === "number" && Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : null;
    const over = hasLog && target !== null && eaten > target;
    const pctText = target ? `${Math.round(( (hasLog ? eaten : 0) / target) * 100)}%` : null;
    const alignRight = p.align === "right";

    return (
      <View style={{ alignItems: alignRight ? "flex-end" : "flex-start", gap: 2 }}>
        <Text
          numberOfLines={1}
          style={{
            fontSize: 10,
            fontWeight: "800",
            color: colors.muted,
            letterSpacing: 0.4,
            textAlign: alignRight ? "right" : "left",
          }}
        >
          {p.label}
        </Text>
        {hasLog ? (
          <Text
            style={{
              fontSize: 13,
              fontWeight: "800",
              color: over ? colors.over : p.color,
              fontVariant: ["tabular-nums"],
              textAlign: alignRight ? "right" : "left",
            }}
          >
            {eaten.toLocaleString("vi-VN", { maximumFractionDigits: digits })}
            {target !== null ? (
              <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>
                {" / "}
                {target.toLocaleString("vi-VN", { maximumFractionDigits: digits })} {p.unit}
              </Text>
            ) : (
              <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}> {p.unit}</Text>
            )}
          </Text>
        ) : (
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Chưa ghi</Text>
        )}

        {over && target !== null ? (
          <Text style={{ fontSize: 10, fontWeight: "700", color: colors.warnText }}>
            Vượt {(eaten - target).toLocaleString("vi-VN", { maximumFractionDigits: digits })} {p.unit}
          </Text>
        ) : target !== null ? (
          <Text style={{ fontSize: 10, color: colors.muted }}>
            Mục tiêu {target.toLocaleString("vi-VN", { maximumFractionDigits: digits })} {p.unit}
            {hasLog && pctText ? ` · ${pctText}` : ""}
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.card}>
      {/* Tiêu đề thẻ */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
          <View>
            <Text style={styles.title}>{heading}</Text>
            <Text style={[styles.muted, { fontSize: 12 }]}>4 cánh hoa dinh dưỡng — đầy dần theo mục tiêu</Text>
          </View>
        </View>
      </View>

      {summary.incomplete_totals ? (
        <Notice kind="warn">
          Tổng chưa đủ: {summary.incomplete_entries} mục thiếu số liệu{missing ? ` (${missing})` : ""}.
        </Notice>
      ) : null}

      {/* Khối Sơ đồ 4 Cánh Hoa + Vòng Tròn Trung Tâm */}
      <View style={{ position: "relative", minHeight: 274, justifyContent: "space-between", paddingVertical: 6 }}>
        {/* Hàng trên: Calo (trái) & Protein (phải) */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          {/* Top-Left: Calo */}
          <View style={{ width: "48%", minHeight: 130, justifyContent: "space-between" }}>
            {renderStatText(PETALS[0])}
            <View style={{ alignSelf: "flex-end", marginRight: 32, marginBottom: 4 }}>
              <GlassPetal
                idSuffix="calo"
                config={PETALS[0]}
                fillRatio={targets.energy_kcal * fillProgress}
                over={hasLog && !!summary.target && summary.eaten.energy_kcal > summary.target.energy_kcal}
                wavePhase={wavePhase}
              />
            </View>
          </View>

          {/* Top-Right: Protein */}
          <View style={{ width: "48%", minHeight: 130, justifyContent: "space-between" }}>
            {renderStatText(PETALS[1])}
            <View style={{ alignSelf: "flex-start", marginLeft: 32, marginBottom: 4 }}>
              <GlassPetal
                idSuffix="protein"
                config={PETALS[1]}
                fillRatio={targets.protein_g * fillProgress}
                over={hasLog && !!summary.target && summary.eaten.protein_g > summary.target.protein_g}
                wavePhase={wavePhase + 1}
              />
            </View>
          </View>
        </View>

        {/* Hàng dưới: Fat (trái) & Carb (phải) */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 12 }}>
          {/* Bottom-Left: Fat */}
          <View style={{ width: "48%", minHeight: 130, justifyContent: "space-between" }}>
            <View style={{ alignSelf: "flex-end", marginRight: 32, marginTop: 4 }}>
              <GlassPetal
                idSuffix="fat"
                config={PETALS[2]}
                fillRatio={targets.fat_g * fillProgress}
                over={hasLog && !!summary.target && summary.eaten.fat_g > summary.target.fat_g}
                wavePhase={wavePhase + 2}
              />
            </View>
            {renderStatText(PETALS[2])}
          </View>

          {/* Bottom-Right: Carb */}
          <View style={{ width: "48%", minHeight: 130, justifyContent: "space-between" }}>
            <View style={{ alignSelf: "flex-start", marginLeft: 32, marginTop: 4 }}>
              <GlassPetal
                idSuffix="carb"
                config={PETALS[3]}
                fillRatio={targets.carb_g * fillProgress}
                over={hasLog && !!summary.target && summary.eaten.carb_g > summary.target.carb_g}
                wavePhase={wavePhase + 3}
              />
            </View>
            {renderStatText(PETALS[3])}
          </View>
        </View>

        {/* Vòng tròn trung tâm (chạm để ghi/chụp bữa ăn) */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ghi bữa ăn hôm nay"
          onPress={onPressCenter}
          style={({ pressed }) => [
            {
              position: "absolute",
              top: "50%",
              left: "50%",
              width: 96,
              height: 96,
              marginTop: -48,
              marginLeft: -48,
              borderRadius: 48,
              borderWidth: 2.2,
              borderColor: "#45413e",
              backgroundColor: colors.white,
              alignItems: "center",
              justifyContent: "center",
              padding: 6,
              zIndex: 10,
              shadowColor: "#1b201c",
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.08,
              shadowRadius: 6,
              elevation: 4,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 10,
              borderWidth: 1.6,
              borderColor: "#45413e",
              backgroundColor: colors.canvas,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="restaurant-outline" size={16} color="#45413e" />
          </View>
          <Text
            style={{
              marginTop: 4,
              fontSize: 9.5,
              fontWeight: "800",
              color: colors.text,
              textAlign: "center",
            }}
          >
            {hasLog ? `${summary.entries_count} MÓN` : "GHI BỮA ĂN"}
          </Text>
          <Text style={{ fontSize: 8.5, color: colors.muted, textAlign: "center" }} numberOfLines={1}>
            {hasLog ? "Nhấn để thêm" : "Chạm bắt đầu"}
          </Text>
        </Pressable>
      </View>

      {!summary.is_complete ? (
        <Notice kind="info">
          Hồ sơ còn thiếu{" "}
          <Text style={{ fontWeight: "700" }}>{missingFieldsText(summary.missing_fields)}</Text> nên chưa tính được
          mức đầy mục tiêu. <LinkText onPress={openOnboarding}>Hoàn tất hồ sơ</LinkText>.
        </Notice>
      ) : null}

      <Text style={[styles.muted, { fontSize: 11.5 }]}>{summary.carb_note}</Text>
    </View>
  );
}
