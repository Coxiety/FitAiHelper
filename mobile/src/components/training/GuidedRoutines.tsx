/**
 * Bài thở và giãn cơ có hướng dẫn (bản native của frontend/src/components/training/GuidedRoutines.tsx), đặt dưới
 * danh sách chương trình ở tab Tập luyện. Không gọi API, không lưu gì.
 * Chép tay và chỉnh từ Coxiety/FitAiHelper@f097112 (Hai Dong Nguyen), GuidedRoutinesSection.tsx: bỏ nút "Lưu buổi
 * tập"; bộ đếm dùng hàm thuần trong lib/guidedRoutines.ts; bước chỉ được đánh dấu xong khi đếm hết giờ; nhãn "Nội
 * dung do nhóm soạn, chưa có nguồn"; không cảnh báo theo nhóm bệnh.
 * Riêng app: bộ đếm tự dừng khi app chuyển nền hoặc rời tab (setInterval không chạy đúng khi app ở nền).
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Pressable, Text, View } from "react-native";

import { PoseIllustration } from "@/components/training/PoseIllustration";
import { Button, colors, SmallButton, styles } from "@/components/ui";
import {
  GUIDED_CONTENT_NOTE,
  GUIDED_ROUTINES,
  PHASE_COLORS,
  breathingTick,
  initialBreathing,
  orbScale,
  type GuidedRoutine,
} from "@/lib/guidedRoutines";

/** Dừng bộ đếm khi app chuyển nền hoặc người dùng rời tab. */
function usePauseWhenHidden(pause: () => void) {
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") pauseRef.current();
    });
    return () => sub.remove();
  }, []);
  useFocusEffect(useCallback(() => () => pauseRef.current(), []));
}

const box = { borderWidth: 1, borderColor: "#e5e7eb", borderRadius: 10, backgroundColor: colors.white, padding: 10, gap: 4 };

export function GuidedRoutines() {
  const [selectedId, setSelectedId] = useState(GUIDED_ROUTINES[0].id);
  const routine = GUIDED_ROUTINES.find((r) => r.id === selectedId) ?? GUIDED_ROUTINES[0];

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Bài thở và giãn cơ có hướng dẫn</Text>
      <Text style={[styles.muted, { fontSize: 12 }]}>{GUIDED_CONTENT_NOTE}</Text>
      <Text style={styles.muted}>Làm theo nhịp đếm và hình minh họa ngay trên màn hình, không cần video.</Text>

      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
        {GUIDED_ROUTINES.map((item) => {
          const active = item.id === routine.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active }}
              onPress={() => setSelectedId(item.id)}
              style={({ pressed }) => [
                {
                  flexGrow: 1,
                  flexBasis: "45%",
                  borderWidth: 1,
                  borderRadius: 10,
                  padding: 10,
                  gap: 2,
                  borderColor: active ? colors.brand : "#e5e7eb",
                  backgroundColor: active ? "#f0fdf4" : colors.white,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={[styles.text, { fontWeight: "600", color: colors.text }]}>{item.title}</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>{item.subtitle}</Text>
              <Text style={[styles.muted, { fontSize: 12, color: colors.text }]}>⏱ {item.durationLabel}</Text>
            </Pressable>
          );
        })}
      </View>

      {routine.kind === "breathing" ? (
        <BreathingPlayer key={routine.id} routine={routine} />
      ) : (
        <StepPlayer key={routine.id} routine={routine} />
      )}
    </View>
  );
}

function SetupBox({ routine }: { routine: GuidedRoutine }) {
  return (
    <View style={box}>
      <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>CHUẨN BỊ</Text>
      {routine.setupSteps.map((s, i) => (
        <Text key={s} style={styles.text}>
          {i + 1}. {s}
        </Text>
      ))}
      <Text style={[styles.muted, { fontSize: 12 }]}>{routine.useWhen}</Text>
    </View>
  );
}

function BreathingPlayer({ routine }: { routine: GuidedRoutine }) {
  const phases = routine.phases ?? [];
  const [running, setRunning] = useState(false);
  const [state, setState] = useState(() => initialBreathing(routine));
  usePauseWhenHidden(() => setRunning(false));

  useEffect(() => {
    if (!running || state.finished) return;
    const id = setInterval(() => setState((s) => breathingTick(routine, s)), 1000);
    return () => clearInterval(id);
  }, [running, state.finished, routine]);

  useEffect(() => {
    if (state.finished) setRunning(false);
  }, [state.finished]);

  // Vòng tròn co giãn mượt theo pha; người dùng bật "Giảm chuyển động" thì đổi ngay, không hiệu ứng
  const scale = useRef(new Animated.Value(orbScale(routine, state))).current;
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);
  const target = orbScale(routine, state);
  useEffect(() => {
    if (reduceMotion) {
      scale.setValue(target);
      return;
    }
    Animated.timing(scale, { toValue: target, duration: 700, useNativeDriver: true }).start();
  }, [target, reduceMotion, scale]);

  const phase = phases[state.phaseIdx];
  const color = phase ? PHASE_COLORS[phase.key] : PHASE_COLORS.rest;
  const reset = () => {
    setRunning(false);
    setState(initialBreathing(routine));
  };

  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <View style={[box, { alignItems: "center", gap: 8 }]}>
        <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>
          {state.finished ? "ĐÃ XONG BÀI THỞ" : `CHU KỲ ${state.cycle} / ${routine.cycles ?? 1}`}
        </Text>
        <View style={{ width: 170, height: 170, alignItems: "center", justifyContent: "center" }}>
          <Animated.View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              position: "absolute",
              width: 170,
              height: 170,
              borderRadius: 85,
              borderWidth: 3,
              borderColor: color,
              backgroundColor: `${color}1f`,
              transform: [{ scale }],
            }}
          />
          <View accessibilityLiveRegion="polite" style={{ alignItems: "center" }}>
            <Text style={[styles.text, { fontWeight: "600", color: colors.text }]}>
              {state.finished ? "Hoàn thành" : phase?.label}
            </Text>
            <Text style={{ fontSize: 36, fontWeight: "700", color: colors.text }}>
              {state.finished ? "✓" : `${state.secondsLeft}s`}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
          {phases.map((p, idx) => {
            const on = idx === state.phaseIdx && !state.finished;
            return (
              <Text
                key={p.key}
                style={{
                  fontSize: 12,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 999,
                  borderWidth: 1,
                  overflow: "hidden",
                  borderColor: on ? colors.text : "#e5e7eb",
                  backgroundColor: on ? colors.text : colors.bg,
                  color: on ? colors.white : colors.muted,
                }}
              >
                {p.label} ({p.seconds}s)
              </Text>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "stretch" }}>
          {!state.finished ? (
            <View style={{ flex: 1 }}>
              <Button title={running ? "Tạm dừng" : "Bắt đầu"} onPress={() => setRunning((r) => !r)} />
            </View>
          ) : null}
          <SmallButton title="Đặt lại" tone="muted" onPress={reset} />
        </View>
      </View>
      <View style={box}>
        <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>PHA HIỆN TẠI</Text>
        <Text style={styles.text}>
          {state.finished
            ? "Bạn đã làm đủ các chu kỳ. Hãy thở tự nhiên vài nhịp trước khi đứng dậy."
            : phase?.instruction}
        </Text>
      </View>
      <SetupBox routine={routine} />
    </View>
  );
}

function StepPlayer({ routine }: { routine: GuidedRoutine }) {
  const steps = routine.steps ?? [];
  const [stepIdx, setStepIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(steps[0]?.durationSec ?? 0);
  const [running, setRunning] = useState(false);
  const [doneSteps, setDoneSteps] = useState<number[]>([]);
  usePauseWhenHidden(() => setRunning(false));
  const step = steps[stepIdx];

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);

  // Đếm hết giờ → dừng và đánh dấu bước xong
  useEffect(() => {
    if (running && secondsLeft === 0) {
      setRunning(false);
      setDoneSteps((d) => (d.includes(stepIdx) ? d : [...d, stepIdx]));
    }
  }, [running, secondsLeft, stepIdx]);

  if (!step) return null;

  const goTo = (i: number) => {
    if (i < 0 || i >= steps.length) return;
    setRunning(false);
    setStepIdx(i);
    setSecondsLeft(steps[i].durationSec);
  };
  const pct = Math.round(((step.durationSec - secondsLeft) / Math.max(step.durationSec, 1)) * 100);
  const allDone = doneSteps.length === steps.length;

  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {steps.map((s, i) => {
          const current = i === stepIdx;
          const done = doneSteps.includes(i);
          return (
            <Pressable
              key={s.title}
              accessibilityRole="button"
              accessibilityLabel={`Bước ${i + 1}: ${s.title}${done ? ", đã xong" : ""}`}
              accessibilityState={{ selected: current }}
              onPress={() => goTo(i)}
              hitSlop={4}
              style={({ pressed }) => [
                {
                  borderWidth: 1,
                  borderRadius: 999,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderColor: current ? colors.brand : done ? "#a7f3d0" : "#e5e7eb",
                  backgroundColor: current ? colors.brand : done ? "#f0fdf4" : colors.white,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: current ? colors.white : done ? colors.brandDark : colors.muted }}>
                {done ? "✓" : `${i + 1}.`}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {allDone ? <Text style={[styles.text, { color: colors.brandDark, fontWeight: "600" }]}>Bạn đã làm xong tất cả các bước.</Text> : null}

      <View style={[box, { alignItems: "center", gap: 8 }]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignSelf: "stretch" }}>
          <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>
            BƯỚC {stepIdx + 1} / {steps.length}
          </Text>
          <Text style={[styles.muted, { fontSize: 12 }]}>{step.durationSec} giây</Text>
        </View>
        <Text style={[styles.title, { alignSelf: "stretch" }]}>{step.title}</Text>
        <PoseIllustration pose={step.pose} label={step.title} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", alignSelf: "stretch" }}>
          <Text style={styles.muted}>Thời gian còn lại</Text>
          <Text accessibilityLiveRegion="polite" style={{ fontSize: 24, fontWeight: "700", color: colors.text }}>
            {secondsLeft === 0 ? "Xong ✓" : `${secondsLeft}s`}
          </Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Thời gian của bước"
          accessibilityValue={{ min: 0, max: 100, now: pct }}
          style={{ height: 8, alignSelf: "stretch", borderRadius: 4, backgroundColor: colors.track, overflow: "hidden" }}
        >
          <View style={{ height: 8, width: `${pct}%`, backgroundColor: colors.brand }} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "stretch" }}>
          <View style={{ flex: 1 }}>
            <Button
              title={running ? "Tạm dừng" : secondsLeft === 0 ? "Làm lại bước này" : "Bắt đầu đếm"}
              onPress={() => {
                if (secondsLeft === 0) setSecondsLeft(step.durationSec);
                setRunning((r) => !r);
              }}
            />
          </View>
          <SmallButton
            title="Đặt lại"
            tone="muted"
            onPress={() => {
              setRunning(false);
              setSecondsLeft(step.durationSec);
            }}
          />
        </View>
      </View>

      <View style={box}>
        {step.instructions.map((line, i) => (
          <Text key={line} style={styles.text}>
            {i + 1}. {line}
          </Text>
        ))}
      </View>
      <View style={box}>
        <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>NHỊP THỞ GỢI Ý</Text>
        <Text style={styles.text}>{step.breathingCue}</Text>
      </View>
      <View style={[box, { backgroundColor: colors.warnBg, borderColor: colors.warnBorder }]}>
        <Text style={{ fontSize: 12, fontWeight: "600", color: colors.warnText }}>LƯU Ý AN TOÀN</Text>
        <Text style={{ fontSize: 14, color: colors.warnText }}>{step.safetyTip}</Text>
      </View>
      <SetupBox routine={routine} />
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <SmallButton title="‹ Bước trước" disabled={stepIdx === 0} onPress={() => goTo(stepIdx - 1)} />
        <SmallButton title="Bước tiếp ›" disabled={stepIdx >= steps.length - 1} onPress={() => goTo(stepIdx + 1)} />
      </View>
    </View>
  );
}
