/**
 * Minh họa SVG động cho 9 tư thế Khởi động & Giãn cơ (bản native dùng react-native-svg).
 * Dùng nhịp frame (~30fps) khi `active` bật để người tập quan sát biên độ di chuyển mượt mà trên cả iOS & Android.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path } from "react-native-svg";

import { colors } from "@/components/ui";
import { extraPalette } from "@/api/training-extras";
import type { PoseKey } from "@/data/guidedRoutines";

const PERIOD_MS = 2800;

export function PoseIllustration({ pose, active = true }: { pose: PoseKey; active?: boolean }) {
  const [phase, setPhase] = useState(0); // 0..1 tuần hoàn

  useEffect(() => {
    if (!active) {
      setPhase(0);
      return;
    }
    let rafId = 0;
    const start = Date.now();
    let lastTick = 0;
    const tick = () => {
      const now = Date.now();
      if (now - lastTick >= 33) {
        lastTick = now;
        setPhase(((now - start) % PERIOD_MS) / PERIOD_MS);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, pose]);

  // Biến động nhịp điều hòa: osc in [-1, 1], wave in [0, 1]
  const rad = phase * Math.PI * 2;
  const osc = Math.sin(rad);
  const cos = Math.cos(rad);
  const wave = 0.5 - 0.5 * cos;

  const stroke = "#334155";
  const accent = extraPalette.fat;
  const floor = "#d6cbc5";

  return (
    <View
      style={{
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: extraPalette.line,
        backgroundColor: extraPalette.pureWhite,
        paddingVertical: 10,
        paddingHorizontal: 14,
      }}
    >
      <Svg width={180} height={140} viewBox="0 0 180 140">
        {/* Mặt sàn */}
        <Line x1={22} y1={124} x2={158} y2={124} stroke={floor} strokeWidth={2.5} strokeLinecap="round" />

        {pose === "neck_roll" && (
          <G>
            <Path
              d="M72 44 C82 54, 98 54, 108 44"
              stroke={accent}
              strokeWidth={3}
              strokeLinecap="round"
              fill="none"
            />
            <G translateX={osc * 7} translateY={Math.abs(osc) * 2.5}>
              <Circle cx={90} cy={32} r={11} stroke={stroke} strokeWidth={3} fill="none" />
              <Circle cx={90 + osc * 3} cy={34} r={1.8} fill={accent} />
            </G>
            <Line x1={90} y1={43} x2={90} y2={88} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={68} y1={58} x2={112} y2={58} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={90} y1={88} x2={76} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={90} y1={88} x2={104} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
          </G>
        )}

        {pose === "shoulder_roll" && (
          <G>
            <Circle cx={90} cy={32} r={11} stroke={stroke} strokeWidth={3} fill="none" />
            <Line x1={90} y1={43} x2={90} y2={88} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={90} y1={88} x2={76} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={90} y1={88} x2={104} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Circle cx={62} cy={58} r={9} stroke={accent} strokeWidth={2} strokeDasharray="3 3" fill="none" />
            <Circle cx={118} cy={58} r={9} stroke={accent} strokeWidth={2} strokeDasharray="3 3" fill="none" />
            <Line
              x1={90}
              y1={56}
              x2={64 - cos * 4}
              y2={58 - osc * 4}
              stroke={stroke}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
            <Line
              x1={90}
              y1={56}
              x2={116 + cos * 4}
              y2={58 - osc * 4}
              stroke={stroke}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
            <Circle cx={62 + cos * 6} cy={58 + osc * 6} r={3} fill={accent} />
            <Circle cx={118 - cos * 6} cy={58 + osc * 6} r={3} fill={accent} />
          </G>
        )}

        {pose === "hip_circle" && (
          <G>
            <Ellipse cx={90} cy={80} rx={24} ry={7} stroke={accent} strokeWidth={2.5} strokeDasharray="4 3" fill="none" />
            <Circle cx={90} cy={30} r={11} stroke={stroke} strokeWidth={3} fill="none" />
            <Line x1={90} y1={41} x2={90 + cos * 7} y2={80 + osc * 2} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Path
              d={`M90 54 L70 68 L${86 + cos * 7} ${80 + osc * 2}`}
              stroke={stroke}
              strokeWidth={3}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M90 54 L110 68 L${94 + cos * 7} ${80 + osc * 2}`}
              stroke={stroke}
              strokeWidth={3}
              strokeLinecap="round"
              fill="none"
            />
            <Line x1={90 + cos * 7} y1={80 + osc * 2} x2={74} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={90 + cos * 7} y1={80 + osc * 2} x2={106} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Circle cx={90 + cos * 14} cy={80 + osc * 4} r={3.2} fill={accent} />
          </G>
        )}

        {pose === "knee_bend" && (
          <G>
            {/* Vòng chỉ báo lên/xuống */}
            <Path d="M48 64 L48 92" stroke={accent} strokeWidth={2.5} strokeLinecap="round" />
            <Path d="M44 86 L48 92 L52 86" stroke={accent} strokeWidth={2.5} strokeLinecap="round" fill="none" />
            <Circle cx={88} cy={34 + wave * 12} r={11} stroke={stroke} strokeWidth={3} fill="none" />
            <Line
              x1={88}
              y1={45 + wave * 12}
              x2={84 - wave * 4}
              y2={80 + wave * 12}
              stroke={stroke}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
            <Line
              x1={86}
              y1={56 + wave * 12}
              x2={112}
              y2={62 + wave * 10}
              stroke={stroke}
              strokeWidth={3}
              strokeLinecap="round"
            />
            {/* Đùi & cẳng chân gập */}
            <Line
              x1={84 - wave * 4}
              y1={80 + wave * 12}
              x2={92 + wave * 10}
              y2={102 + wave * 2}
              stroke={stroke}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
            <Line
              x1={92 + wave * 10}
              y1={102 + wave * 2}
              x2={86}
              y2={122}
              stroke={stroke}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
            <Circle cx={92 + wave * 10} cy={102 + wave * 2} r={3.5} fill={accent} />
          </G>
        )}

        {pose === "ankle_raise" && (
          <G>
            <G translateY={-wave * 8}>
              <Circle cx={90} cy={34} r={11} stroke={stroke} strokeWidth={3} fill="none" />
              <Line x1={90} y1={45} x2={90} y2={88} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
              <Line x1={70} y1={60} x2={110} y2={60} stroke={stroke} strokeWidth={3} strokeLinecap="round" />
              <Line x1={90} y1={88} x2={82} y2={118} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
              <Line x1={90} y1={88} x2={98} y2={118} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
              <Line x1={82} y1={118} x2={75} y2={123} stroke={accent} strokeWidth={3.5} strokeLinecap="round" />
              <Line x1={98} y1={118} x2={105} y2={123} stroke={accent} strokeWidth={3.5} strokeLinecap="round" />
            </G>
            <Circle cx={75} cy={121} r={3} fill={accent} opacity={wave} />
            <Circle cx={105} cy={121} r={3} fill={accent} opacity={wave} />
          </G>
        )}

        {pose === "neck_tilt" && (
          <G>
            <Path d="M62 28 C66 20, 74 18, 82 18" stroke={accent} strokeWidth={2.5} strokeLinecap="round" fill="none" />
            <G rotation={osc * 18} originX={90} originY={46}>
              <Circle cx={90} cy={32} r={11} stroke={stroke} strokeWidth={3} fill="none" />
              <Path
                d="M112 58 C114 42, 108 30, 98 27"
                stroke={stroke}
                strokeWidth={3}
                strokeLinecap="round"
                fill="none"
              />
            </G>
            <Line x1={90} y1={44} x2={90} y2={88} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={68} y1={58} x2={112} y2={58} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={68} y1={58} x2={64} y2={84 + wave * 3} stroke={accent} strokeWidth={3} strokeLinecap="round" />
            <Line x1={90} y1={88} x2={76} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={90} y1={88} x2={104} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
          </G>
        )}

        {pose === "overhead_reach" && (
          <G>
            <Circle cx={90} cy={46} r={11} stroke={stroke} strokeWidth={3} fill="none" />
            <Line x1={90} y1={57} x2={90} y2={92} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Path
              d={`M90 62 L${76 + wave * 3} ${36 - wave * 6} L90 ${18 - wave * 6}`}
              stroke={accent}
              strokeWidth={3.2}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M90 62 L${104 - wave * 3} ${36 - wave * 6} L90 ${18 - wave * 6}`}
              stroke={accent}
              strokeWidth={3.2}
              strokeLinecap="round"
              fill="none"
            />
            <Circle cx={90} cy={17 - wave * 6} r={3.5} fill={accent} />
            <Line x1={90} y1={92} x2={78} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={90} y1={92} x2={102} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
          </G>
        )}

        {pose === "cat_cow" && (
          <G>
            {/* Đùi & tay chống sàn */}
            <Line x1={54} y1={92} x2={54} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            <Line x1={54} y1={122} x2={38} y2={122} stroke={stroke} strokeWidth={3} strokeLinecap="round" />
            <Line x1={120} y1={92} x2={120} y2={122} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
            {/* Cột sống uốn cong giữa Bò (-1) và Mèo (+1) */}
            <Path
              d={`M54 92 Q 87 ${92 - osc * 22} 120 92`}
              stroke={accent}
              strokeWidth={4}
              strokeLinecap="round"
              fill="none"
            />
            {/* Đầu ngẩng/thu nhẹ theo nhịp */}
            <Circle cx={133} cy={84 + osc * 7} r={10} stroke={stroke} strokeWidth={3} fill="none" />
          </G>
        )}

        {pose === "child_pose" && (
          <G>
            <Path
              d={`M48 118 Q 52 96 74 ${96 - wave * 4} Q 96 ${98 - wave * 4} 118 116`}
              stroke={stroke}
              strokeWidth={4}
              strokeLinecap="round"
              fill="none"
            />
            <Line x1={108} y1={112} x2={150 + wave * 6} y2={121} stroke={accent} strokeWidth={3.2} strokeLinecap="round" />
            <Circle cx={126} cy={113 + wave * 1.5} r={9.5} stroke={stroke} strokeWidth={3} fill="none" />
            <Path d="M48 118 L72 122" stroke={stroke} strokeWidth={3.5} strokeLinecap="round" />
          </G>
        )}
      </Svg>
    </View>
  );
}
