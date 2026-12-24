/**
 * Hướng dẫn Cơ bản Từng bước (Trực quan · Không Video) trên tab Tập luyện:
 *   - Tập thở Hộp 4–4–4–4 & Thở Thư giãn 4–7–8 (vòng tròn nhịp thở Animated + đồng hồ đếm từng thì)
 *   - Khởi động khớp cơ bản & Giãn cơ Cổ–Vai–Lưng (minh họa SVG động + đếm ngược từng bước + nhịp thở + lưu ý an toàn)
 */
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Alert, Animated, Linking, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError } from "@/api/client";
import { extraPalette, hasGuided3d, trainingExtrasApi } from "@/api/training-extras";
import { friendlyTrainingError } from "@/api/training-extras";
import { PoseIllustration } from "@/components/training/GuidedPoseIllustration";
import { GuidedStep3DWeb } from "@/components/training/GuidedStep3DWeb";
import { colors, styles } from "@/components/ui";
import { GUIDED_ROUTINES, type GuidedRoutine } from "@/data/guidedRoutines";
import { safeHttpUrl } from "@/lib/markdown";

/** Mở link nguồn của bài thở (như ChatMarkdown.openLink): chỉ http(s), báo lỗi nếu không mở được. */
async function openSource(url: string) {
  const safe = safeHttpUrl(url);
  if (!safe) return;
  try {
    await Linking.openURL(safe);
  } catch {
    Alert.alert("Không mở được liên kết.");
  }
}

function SaveRoutineButton({
  routine,
  onSaved,
  onUnauthorized,
}: {
  routine: GuidedRoutine;
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");

  const handleSave = async () => {
    setBusy(true);
    setError("");
    setSavedMsg("");
    try {
      await trainingExtrasApi.createWorkout({
        activity_name: routine.title,
        duration_min: routine.logMinutes,
        category: "mobility",
        intensity: "light",
        notes: "Hoàn thành bài hướng dẫn từng bước trên app FitAI",
      });
      setSavedMsg("Đã lưu vào Nhật ký buổi tập!");
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(friendlyTrainingError(err, "Không lưu được buổi tập. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => void handleSave()}
        disabled={busy}
        style={({ pressed }) => [
          {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: extraPalette.line,
            backgroundColor: extraPalette.pureWhite,
            paddingHorizontal: 14,
            paddingVertical: 10,
            opacity: busy ? 0.6 : pressed ? 0.75 : 1,
          },
        ]}
      >
        <Ionicons name="checkmark-circle-outline" size={16} color={extraPalette.protein} />
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
          {busy ? "Đang lưu…" : `Lưu buổi tập (${routine.logMinutes} phút)`}
        </Text>
      </Pressable>
      {savedMsg ? <Text style={{ fontSize: 12, fontWeight: "700", color: colors.brand }}>{savedMsg}</Text> : null}
      {error ? <Text style={{ fontSize: 12, color: colors.errorText }}>{error}</Text> : null}
    </View>
  );
}

function BreathingPlayer({
  routine,
  onSaved,
  onUnauthorized,
}: {
  routine: GuidedRoutine;
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const phases = routine.phases ?? [];
  const totalCycles = routine.cycles ?? 5;

  const [running, setRunning] = useState(false);
  const [cycle, setCycle] = useState(1);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(phases[0]?.seconds ?? 4);
  const [completed, setCompleted] = useState(false);

  const scaleAnim = useRef(new Animated.Value(0.68)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const shakeX = useRef(new Animated.Value(0)).current;
  const shakeY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setRunning(false);
    setCycle(1);
    setPhaseIdx(0);
    setSecondsLeft(phases[0]?.seconds ?? 4);
    setCompleted(false);
  }, [routine.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running || completed || phases.length === 0) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        const nextIdx = phaseIdx + 1;
        if (nextIdx < phases.length) {
          setPhaseIdx(nextIdx);
          return phases[nextIdx].seconds;
        }
        if (cycle < totalCycles) {
          setCycle((c) => c + 1);
          setPhaseIdx(0);
          return phases[0].seconds;
        }
        setRunning(false);
        setCompleted(true);
        return 0;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, completed, phaseIdx, cycle, totalCycles, phases]);

  const currentPhase = phases[phaseIdx] ?? phases[0];

  // Vòng tròn nhịp thở co giãn mượt theo thì
  useEffect(() => {
    if (!currentPhase) return;
    const isInitialIdle = !running && cycle === 1 && phaseIdx === 0 && !completed;
    const target = isInitialIdle
      ? 0.72
      : currentPhase.key === "inhale" || currentPhase.key === "hold"
        ? 1.0
        : 0.68;

    const duration =
      running && !completed && (currentPhase.key === "inhale" || currentPhase.key === "exhale")
        ? currentPhase.seconds * 950
        : 450;

    Animated.timing(scaleAnim, {
      toValue: target,
      duration,
      useNativeDriver: true,
    }).start();
  }, [running, currentPhase, cycle, phaseIdx, completed, scaleAnim]);

  // Ở thì "Giữ hơi" (hold): vòng tròn rung rung & phập phồng nhẹ để cảm nhận nhịp giữ
  useEffect(() => {
    if (!running || completed || currentPhase?.key !== "hold") {
      pulseAnim.setValue(1);
      shakeX.setValue(0);
      shakeY.setValue(0);
      return;
    }

    const stepMs = 110;
    const anim = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.032, duration: stepMs * 2, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 0.982, duration: stepMs * 2, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1.024, duration: stepMs * 2, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 0.992, duration: stepMs * 2, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(shakeX, { toValue: 2.2, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: -2.4, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: 1.8, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: -1.6, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: 1.2, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: 0, duration: stepMs, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(shakeY, { toValue: -1.6, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeY, { toValue: 2.0, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeY, { toValue: -1.4, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeY, { toValue: 1.2, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeY, { toValue: -0.8, duration: stepMs, useNativeDriver: true }),
          Animated.timing(shakeY, { toValue: 0, duration: stepMs, useNativeDriver: true }),
        ]),
      ]),
    );
    anim.start();
    return () => {
      anim.stop();
      pulseAnim.setValue(1);
      shakeX.setValue(0);
      shakeY.setValue(0);
    };
  }, [running, completed, currentPhase?.key, pulseAnim, shakeX, shakeY]);

  const reset = () => {
    setRunning(false);
    setCycle(1);
    setPhaseIdx(0);
    setSecondsLeft(phases[0]?.seconds ?? 4);
    setCompleted(false);
  };

  const skipPhase = () => {
    if (phases.length === 0) return;
    const nextIdx = (phaseIdx + 1) % phases.length;
    if (nextIdx === 0) {
      if (cycle < totalCycles) setCycle((c) => c + 1);
      else {
        setRunning(false);
        setCompleted(true);
        return;
      }
    }
    setPhaseIdx(nextIdx);
    setSecondsLeft(phases[nextIdx].seconds);
  };

  return (
    <View style={{ gap: 14 }}>
      {/* Vòng tròn nhịp thở trực quan */}
      <View
        style={{
          alignItems: "center",
          borderRadius: 18,
          borderWidth: 1,
          borderColor: extraPalette.line,
          backgroundColor: extraPalette.pureWhite,
          padding: 16,
          gap: 12,
        }}
      >
        <View style={{ width: 150, height: 150, alignItems: "center", justifyContent: "center" }}>
          <Animated.View
            style={{
              width: 144,
              height: 144,
              borderRadius: 72,
              backgroundColor: `${currentPhase?.color ?? "#2ebd85"}22`,
              borderWidth: 3,
              borderColor: currentPhase?.color ?? "#2ebd85",
              alignItems: "center",
              justifyContent: "center",
              transform: [
                { translateX: shakeX },
                { translateY: shakeY },
                { scale: Animated.multiply(scaleAnim, pulseAnim) },
              ],
            }}
          >
            <Text style={{ fontSize: 34, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] }}>
              {completed ? "✓" : `${secondsLeft}s`}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: "700", color: currentPhase?.color ?? colors.brand }}>
              {completed ? "Hoàn thành!" : currentPhase?.label}
            </Text>
          </Animated.View>
        </View>

        <View style={{ alignItems: "center", gap: 4 }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>
            Chu kỳ {cycle} / {totalCycles}
          </Text>
          <Text style={[styles.text, { textAlign: "center", lineHeight: 20 }]}>
            {completed
              ? "Tuyệt vời! Bạn đã hoàn thành toàn bộ bài thở điều hòa."
              : currentPhase?.instruction}
          </Text>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (completed) {
                reset();
                setRunning(true);
              } else {
                setRunning((r) => !r);
              }
            }}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderRadius: 12,
                backgroundColor: colors.brand,
                paddingHorizontal: 16,
                paddingVertical: 10,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons name={running ? "pause" : "play"} size={15} color="#ffffff" />
            <Text style={{ color: "#ffffff", fontWeight: "700", fontSize: 13 }}>
              {completed ? "Tập lại" : running ? "Tạm dừng" : "Bắt đầu"}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={skipPhase}
            disabled={completed}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: extraPalette.line,
                backgroundColor: extraPalette.canvas,
                paddingHorizontal: 12,
                paddingVertical: 10,
                opacity: completed ? 0.5 : pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="play-skip-forward-outline" size={14} color={colors.text} />
            <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>Chuyển thì</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={reset}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: extraPalette.line,
                backgroundColor: extraPalette.canvas,
                paddingHorizontal: 12,
                paddingVertical: 10,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="refresh-outline" size={14} color={colors.muted} />
            <Text style={{ color: colors.muted, fontWeight: "600", fontSize: 13 }}>Đặt lại</Text>
          </Pressable>
        </View>
      </View>

      {/* Thứ tự các thì */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {phases.map((p, idx) => {
          const isCurrent = idx === phaseIdx && !completed;
          return (
            <View
              key={p.key}
              style={{
                flexGrow: 1,
                minWidth: 72,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: isCurrent ? p.color : extraPalette.line,
                backgroundColor: isCurrent ? `${p.color}14` : extraPalette.pureWhite,
                padding: 8,
                gap: 2,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "700", color: isCurrent ? p.color : colors.text }}>
                {p.label}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>{p.seconds} giây</Text>
            </View>
          );
        })}
      </View>

      {/* Tư thế chuẩn bị */}
      <View
        style={{
          borderRadius: 14,
          borderWidth: 1,
          borderColor: extraPalette.line,
          backgroundColor: extraPalette.pureWhite,
          padding: 12,
          gap: 6,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text, textTransform: "uppercase" }}>
          Tư thế chuẩn bị
        </Text>
        {routine.setupSteps.map((s, i) => (
          <View key={s} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: "800", color: routine.accentColor }}>{i + 1}.</Text>
            <Text style={{ flex: 1, fontSize: 13, color: colors.muted, lineHeight: 19 }}>{s}</Text>
          </View>
        ))}
      </View>

      <SaveRoutineButton routine={routine} onSaved={onSaved} onUnauthorized={onUnauthorized} />
    </View>
  );
}

function StepMobilityPlayer({
  routine,
  onSaved,
  onUnauthorized,
}: {
  routine: GuidedRoutine;
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const steps = routine.steps ?? [];
  const [stepIdx, setStepIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(steps[0]?.durationSec ?? 30);
  const [running, setRunning] = useState(false);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);

  useEffect(() => {
    setStepIdx(0);
    setSecondsLeft(steps[0]?.durationSec ?? 30);
    setRunning(false);
    setCompletedSteps([]);
  }, [routine.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running || steps.length === 0) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        setCompletedSteps((done) => (done.includes(stepIdx) ? done : [...done, stepIdx]));
        if (stepIdx + 1 < steps.length) {
          const next = stepIdx + 1;
          setStepIdx(next);
          return steps[next].durationSec;
        }
        setRunning(false);
        return 0;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, stepIdx, steps]);

  const step = steps[stepIdx];
  if (!step) return null;

  const selectStep = (idx: number) => {
    setRunning(false);
    setStepIdx(idx);
    setSecondsLeft(steps[idx].durationSec);
  };

  const progressPct = Math.round(((step.durationSec - secondsLeft) / Math.max(step.durationSec, 1)) * 100);

  return (
    <View style={{ gap: 12 }}>
      {/* Chọn bước nhanh */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {steps.map((s, idx) => {
          const active = idx === stepIdx;
          const done = completedSteps.includes(idx);
          return (
            <Pressable
              key={s.title}
              accessibilityRole="button"
              onPress={() => selectStep(idx)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? routine.accentColor : extraPalette.line,
                backgroundColor: active ? routine.accentColor : extraPalette.pureWhite,
                paddingHorizontal: 12,
                paddingVertical: 6,
              }}
            >
              {done && !active ? <Ionicons name="checkmark-circle" size={13} color={extraPalette.protein} /> : null}
              <Text style={{ fontSize: 12, fontWeight: "700", color: active ? "#ffffff" : colors.text }}>
                {idx + 1}. {s.title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Khung minh họa động + Đồng hồ */}
      <View
        style={{
          borderRadius: 18,
          borderWidth: 1,
          borderColor: extraPalette.line,
          backgroundColor: extraPalette.pureWhite,
          padding: 14,
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase" }}>
            BƯỚC {stepIdx + 1} / {steps.length}
          </Text>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text }}>{step.durationSec} giây</Text>
        </View>

        {hasGuided3d(step.pose) ? (
          <GuidedStep3DWeb
            pose={step.pose}
            running={running}
            elapsedSec={step.durationSec - secondsLeft}
            nextPose={steps[stepIdx + 1]?.pose}
            accent={routine.accentColor}
          />
        ) : (
          <PoseIllustration pose={step.pose} active={running} />
        )}

        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
          <Text style={{ fontSize: 12, color: colors.muted }}>Thời gian còn lại</Text>
          <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] }}>
            {secondsLeft}s
          </Text>
        </View>

        <View style={{ height: 8, borderRadius: 999, backgroundColor: colors.track, overflow: "hidden" }}>
          <View style={{ width: `${progressPct}%`, height: "100%", backgroundColor: routine.accentColor }} />
        </View>

        <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (secondsLeft === 0) setSecondsLeft(step.durationSec);
              setRunning((r) => !r);
            }}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderRadius: 12,
                backgroundColor: colors.brand,
                paddingHorizontal: 16,
                paddingVertical: 10,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons name={running ? "pause" : "play"} size={15} color="#ffffff" />
            <Text style={{ color: "#ffffff", fontWeight: "700", fontSize: 13 }}>
              {running ? "Tạm dừng" : secondsLeft === 0 ? "Tập lại bước" : "Bắt đầu đếm"}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setRunning(false);
              setSecondsLeft(step.durationSec);
            }}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: extraPalette.line,
                backgroundColor: extraPalette.canvas,
                paddingHorizontal: 12,
                paddingVertical: 10,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="refresh-outline" size={14} color={colors.muted} />
            <Text style={{ color: colors.muted, fontWeight: "600", fontSize: 13 }}>Đặt lại</Text>
          </Pressable>
        </View>
      </View>

      {/* Hướng dẫn từng bước & Lưu ý */}
      <View
        style={{
          borderRadius: 16,
          borderWidth: 1,
          borderColor: extraPalette.line,
          backgroundColor: extraPalette.pureWhite,
          padding: 14,
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>{step.title}</Text>
        {step.instructions.map((line, idx) => (
          <View key={line} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: routine.accentColor }}>{idx + 1}.</Text>
            <Text style={{ flex: 1, fontSize: 13, color: colors.text, lineHeight: 19 }}>{line}</Text>
          </View>
        ))}

        <View
          style={{
            marginTop: 4,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: "#bbf7d0",
            backgroundColor: "#eefaf3",
            padding: 10,
            gap: 3,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name="leaf-outline" size={14} color={colors.brand} />
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.brand }}>Nhịp thở gợi ý</Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.brandDark, lineHeight: 17 }}>{step.breathingCue}</Text>
        </View>

        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.warnBorder,
            backgroundColor: colors.warnBg,
            padding: 10,
            gap: 3,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.warnText} />
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.warnText }}>Lưu ý an toàn</Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.warnText, lineHeight: 17 }}>{step.safetyTip}</Text>
        </View>
      </View>

      {/* Bước trước / Bước tiếp */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => selectStep(Math.max(0, stepIdx - 1))}
          disabled={stepIdx === 0}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: extraPalette.line,
            backgroundColor: extraPalette.pureWhite,
            paddingVertical: 10,
            opacity: stepIdx === 0 ? 0.45 : 1,
          }}
        >
          <Ionicons name="chevron-back" size={15} color={colors.text} />
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.text }}>Bước trước</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => selectStep(Math.min(steps.length - 1, stepIdx + 1))}
          disabled={stepIdx >= steps.length - 1}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: extraPalette.line,
            backgroundColor: extraPalette.pureWhite,
            paddingVertical: 10,
            opacity: stepIdx >= steps.length - 1 ? 0.45 : 1,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.text }}>Bước tiếp</Text>
          <Ionicons name="chevron-forward" size={15} color={colors.text} />
        </Pressable>
      </View>

      <SaveRoutineButton routine={routine} onSaved={onSaved} onUnauthorized={onUnauthorized} />
    </View>
  );
}

/** Khối Hướng dẫn Cơ bản Từng bước (Tập thở & Mobility không video). */
export function GuidedRoutinesSection({
  onSaved,
  onUnauthorized,
}: {
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(GUIDED_ROUTINES[0].id);
  const selected = GUIDED_ROUTINES.find((r) => r.id === selectedId) ?? GUIDED_ROUTINES[0];

  return (
    <View style={styles.card}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: extraPalette.line,
        }}
      >
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 12,
            backgroundColor: "#fdf3e7",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="body-outline" size={18} color={extraPalette.fat} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Hướng dẫn Cơ bản Từng bước</Text>
          <Text style={[styles.muted, { fontSize: 12 }]}>Tập thở & khởi động trực quan · Không cần video</Text>
        </View>
      </View>

      {/* Chọn 1 trong 4 bài tập */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {GUIDED_ROUTINES.map((item) => {
          const active = item.id === selected.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => setSelectedId(item.id)}
              style={{
                width: "48.5%",
                borderRadius: 14,
                borderWidth: 1.5,
                borderColor: active ? item.accentColor : extraPalette.line,
                backgroundColor: active ? `${item.accentColor}12` : extraPalette.canvas,
                padding: 10,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: "700", color: active ? item.accentColor : colors.muted }}>
                {item.badge}
              </Text>
              <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
                {item.title}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>{item.durationLabel}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Thông tin bài đang chọn */}
      <View
        style={{
          borderRadius: 14,
          borderWidth: 1,
          borderColor: extraPalette.line,
          backgroundColor: extraPalette.canvas,
          padding: 12,
          gap: 12,
        }}
      >
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>{selected.title}</Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>{selected.subtitle}</Text>
          <Text style={{ fontSize: 12, color: colors.brand, fontWeight: "600" }}>Lợi ích: {selected.benefit}</Text>
          {selected.sources && selected.sources.length > 0 ? (
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 11, color: colors.muted }}>
                Nguồn:{" "}
                {selected.sources.map((s, i) => (
                  <Text key={s.url}>
                    {i > 0 ? ", " : ""}
                    <Text
                      style={{ textDecorationLine: "underline" }}
                      onPress={() => void openSource(s.url)}
                      accessibilityRole="link"
                    >
                      {s.label}
                    </Text>
                  </Text>
                ))}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>
                {selected.sourceNote ?? "Số chu kỳ là lựa chọn của nhóm trong khoảng tài liệu khuyến nghị."}
              </Text>
            </View>
          ) : null}
        </View>

        {selected.kind === "breathing" ? (
          <BreathingPlayer routine={selected} onSaved={onSaved} onUnauthorized={onUnauthorized} />
        ) : (
          <StepMobilityPlayer routine={selected} onSaved={onSaved} onUnauthorized={onUnauthorized} />
        )}
      </View>
    </View>
  );
}
