"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Box,
  CheckCircle2,
  Dumbbell,
  Minus,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";

import { MuscleBodyMap } from "@/components/training/MuscleBodyMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  friendlyTrainingError,
  MUSCLE_GROUP_LABELS,
  trainingExtrasApi,
  type CuratedExercise,
  type DailyWorkoutPlan,
  type ExerciseSource,
  type MuscleGroupCode,
  type WorkoutLogCategory,
  type WorkoutLogItem,
} from "@/lib/training-extras";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { exercise3dEntry, type Exercise3DEntry } from "@/lib/exercise3d";

// Viewer 3D (gói three) chỉ nạp ở client, khi người dùng mở modal → không làm nặng bundle ban đầu của trang
const Exercise3DViewer = dynamic(() => import("@/components/training/Exercise3DViewer"), {
  ssr: false,
  loading: () => null,
});

/** Link "Xem hướng dẫn" mở YouTube ở tab mới (video riêng hoặc link tìm kiếm do server tạo). */
function VideoGuideLink({ url, name }: { url: string; name: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Xem hướng dẫn ${name} trên YouTube (mở tab mới)`}
      className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded"
    >
      <PlayCircle aria-hidden className="h-3.5 w-3.5" />
      Xem hướng dẫn
    </a>
  );
}

/** Dòng nguồn tham chiếu gọn (nhỏ, màu nhạt, link mở tab mới). */
function ExerciseSourceLinks({
  sources,
  note,
  prefix = "Nguồn",
  className,
}: {
  sources?: ExerciseSource[];
  note?: string;
  prefix?: string;
  className?: string;
}) {
  const safe = (sources ?? []).filter((s) => /^https?:\/\//i.test(s.url));
  if (safe.length === 0) return null;
  return (
    <div className={cn("text-[11px] leading-snug text-muted", className)}>
      <p>
        {prefix}:{" "}
        {safe.map((s, i) => (
          <span key={`${s.url}-${s.label}`}>
            {i > 0 && ", "}
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">
              {s.label}
            </a>
          </span>
        ))}
      </p>
      {note ? <p className="mt-0.5">{note}</p> : null}
    </div>
  );
}

interface Viewing3D {
  name: string;
  entry: Exercise3DEntry;
}

/** "Xem hướng dẫn" (YouTube) + "Xem mô hình 3D" (chỉ bài có mô hình trong EXERCISE_3D và không bị tắt), cạnh nhau. */
function ExerciseGuideLinks({
  id,
  name,
  videoUrl,
  onOpen3D,
}: {
  id: string;
  name: string;
  videoUrl: string;
  onOpen3D: (v: Viewing3D) => void;
}) {
  const entry = exercise3dEntry(id);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <VideoGuideLink url={videoUrl} name={name} />
      {entry && (
        <button
          type="button"
          onClick={() => onOpen3D({ name, entry })}
          aria-label={`Xem mô hình 3D động tác ${name}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded"
        >
          <Box aria-hidden className="h-3.5 w-3.5" />
          Xem mô hình 3D
        </button>
      )}
    </div>
  );
}

interface DailyWorkoutPlannerProps {
  onWorkoutLogged: () => void;
  onUnauthorized: () => void;
}

const FOCUS_TABS: { value: string; label: string }[] = [
  { value: "auto", label: "AI Tự động hôm nay" },
  { value: "calisthenics", label: "Calisthenics cơ bản" },
  { value: "weights", label: "Tạ & Máy tập" },
  { value: "upper", label: "Thân trên" },
  { value: "lower", label: "Thân dưới" },
];

const TRACK_FILTERS: { value: "all" | "calisthenics" | "weights"; label: string }[] = [
  { value: "all", label: "Tất cả bài tập" },
  { value: "calisthenics", label: "Calisthenics" },
  { value: "weights", label: "Tạ & Máy" },
];

interface SelectedEntry {
  exercise: CuratedExercise;
  sets: number;
}

function uniqueMuscles(list: MuscleGroupCode[]): MuscleGroupCode[] {
  const seen = new Set<MuscleGroupCode>();
  const out: MuscleGroupCode[] = [];
  for (const m of list) {
    if (!seen.has(m)) {
      seen.add(m);
      out.push(m);
    }
  }
  return out;
}

export function DailyWorkoutPlanner({ onWorkoutLogged, onUnauthorized }: DailyWorkoutPlannerProps) {
  const [focus, setFocus] = useState<string>("auto");
  const [plan, setPlan] = useState<DailyWorkoutPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<SelectedEntry[]>([]);
  const [showCatalog, setShowCatalog] = useState(false);
  const [catalogTrack, setCatalogTrack] = useState<"all" | "calisthenics" | "weights">("all");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [viewing3D, setViewing3D] = useState<Viewing3D | null>(null);
  const close3D = useCallback(() => setViewing3D(null), []);
  const [completedSummary, setCompletedSummary] = useState<{
    log: WorkoutLogItem;
    exerciseCount: number;
    totalSets: number;
    primary: MuscleGroupCode[];
    secondary: MuscleGroupCode[];
  } | null>(null);

  const loadPlan = useCallback(
    (targetFocus: string, refresh = false) => {
      if (refresh) {
        setRefreshing(true);
        setCompletedSummary(null);
      } else {
        setLoading(true);
      }
      setError("");
      trainingExtrasApi
        .dailyPlan(targetFocus, undefined, refresh)
        .then((res) => {
          setPlan(res);
          setSelected(
            res.recommended_exercises.map((ex) => ({
              exercise: ex,
              sets: Math.max(1, Math.min(8, ex.default_sets || res.recommended_sets_per_exercise || 3)),
            }))
          );
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            onUnauthorized();
            return;
          }
          setError(friendlyTrainingError(err, "Không tải được giáo án AI hôm nay."));
        })
        .finally(() => {
          setLoading(false);
          setRefreshing(false);
        });
    },
    [onUnauthorized]
  );

  useEffect(() => {
    loadPlan(focus);
  }, [focus, loadPlan]);

  const selectedIds = useMemo(() => new Set(selected.map((s) => s.exercise.id)), [selected]);

  const { livePrimary, liveSecondary, totalSets, estimatedMinutes } = useMemo(() => {
    const prim: MuscleGroupCode[] = [];
    const sec: MuscleGroupCode[] = [];
    let setsCount = 0;
    let mins = 0;
    for (const item of selected) {
      setsCount += item.sets;
      mins += item.sets * (item.exercise.est_min_per_set || 2.5);
      prim.push(...(item.exercise.primary_muscles ?? []));
      sec.push(...(item.exercise.secondary_muscles ?? []));
    }
    const pUniq = uniqueMuscles(prim);
    const pSet = new Set(pUniq);
    const sUniq = uniqueMuscles(sec).filter((m) => !pSet.has(m));
    return {
      livePrimary: pUniq,
      liveSecondary: sUniq,
      totalSets: setsCount,
      estimatedMinutes: selected.length > 0 ? Math.max(8, Math.round(mins + 4)) : 0,
    };
  }, [selected]);

  const catalogExercises = useMemo(() => {
    const all = plan?.all_exercises ?? [];
    if (catalogTrack === "all") return all;
    if (catalogTrack === "weights") {
      return all.filter((ex) => ex.track === "weights" || ex.track === "weights_machines");
    }
    return all.filter((ex) => ex.track === catalogTrack);
  }, [plan, catalogTrack]);

  const updateSets = (id: string, delta: number) => {
    setSelected((prev) =>
      prev.map((item) =>
        item.exercise.id === id
          ? { ...item, sets: Math.max(1, Math.min(8, item.sets + delta)) }
          : item
      )
    );
  };

  const toggleExercise = (ex: CuratedExercise) => {
    setSelected((prev) => {
      if (prev.some((s) => s.exercise.id === ex.id)) {
        return prev.filter((s) => s.exercise.id !== ex.id);
      }
      const fallbackSets = plan?.recommended_sets_per_exercise ?? 3;
      return [...prev, { exercise: ex, sets: Math.max(1, Math.min(8, ex.default_sets || fallbackSets)) }];
    });
  };

  const handleResetToAi = () => {
    if (!plan) return;
    setSelected(
      plan.recommended_exercises.map((ex) => ({
        exercise: ex,
        sets: Math.max(1, Math.min(8, ex.default_sets || plan.recommended_sets_per_exercise || 3)),
      }))
    );
    setCompletedSummary(null);
  };

  const handleCompleteAndSave = async () => {
    if (selected.length === 0 || !plan) return;
    setSaving(true);
    setSaveError("");
    const combinedMuscles = uniqueMuscles([...livePrimary, ...liveSecondary]);
    const focusLabel = FOCUS_TABS.find((t) => t.value === focus)?.label ?? "Buổi tập AI";
    const summaryText = selected.map((s) => `${s.exercise.name} (${s.sets} set)`).join(", ");
    const hasCardio = selected.every((s) => s.exercise.track === "cardio");
    const hasMobility = selected.every((s) => s.exercise.track === "mobility");
    const category: WorkoutLogCategory = hasCardio ? "cardio" : hasMobility ? "mobility" : "strength";

    try {
      const created = await trainingExtrasApi.createWorkout({
        activity_name: `${focusLabel} · ${selected.length} bài (${totalSets} set)`,
        duration_min: estimatedMinutes,
        category,
        intensity: plan.recommended_intensity,
        notes: summaryText.slice(0, 380),
        muscle_groups: combinedMuscles,
      });
      setCompletedSummary({
        log: created,
        exerciseCount: selected.length,
        totalSets,
        primary: livePrimary,
        secondary: liveSecondary,
      });
      onWorkoutLogged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setSaveError(friendlyTrainingError(err, "Không lưu được buổi tập."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="daily-ai-planner-title"
      className="rounded-3xl border border-line/75 bg-surface/90 p-5 sm:p-6 shadow-card backdrop-blur-md space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 pb-3.5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex h-9 w-9 items-center justify-center rounded-2xl bg-brand-600/15 text-brand-700"
          >
            <Dumbbell className="h-5 w-5" />
          </span>
          <div>
            <h2 id="daily-ai-planner-title" className="text-lg font-bold tracking-tight text-ink">
              Lịch Tập Hôm Nay Theo Hồ Sơ (Calisthenics &amp; Tạ)
            </h2>
            <p className="text-xs sm:text-sm text-muted">
              AI tự tính số bài, thời lượng &amp; độ an toàn theo hồ sơ sức khỏe; bạn tự chỉnh số set và thêm bài cơ bản.
            </p>
          </div>
        </div>
        {plan ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">
              AI gợi ý: {plan.recommended_exercise_count} bài · ~{plan.recommended_duration_min} phút
            </Badge>
            <Badge tone="neutral">
              {plan.recommended_level === "beginner" ? "Mức Người mới" : "Mức Trung bình"}
            </Badge>
          </div>
        ) : null}
      </div>

      {/* Focus Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Chọn nhóm buổi tập">
        {FOCUS_TABS.map((tab) => {
          const active = focus === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setFocus(tab.value);
                setCompletedSummary(null);
              }}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors",
                active
                  ? "bg-brand-700 text-white shadow-sm"
                  : "border border-line bg-white text-muted hover:text-ink"
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      ) : null}

      {loading && !plan ? (
        <p className="text-sm text-muted">Đang phân tích hồ sơ và lập buổi tập hôm nay…</p>
      ) : null}

      {plan ? (
        <>
          {/* AI Rationale & Safety Banner */}
          <div className="rounded-2xl border border-brand-200/80 bg-brand-50/60 p-4 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 flex-1 min-w-[220px]">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                <p className="text-sm text-ink leading-relaxed">{plan.rationale}</p>
              </div>
              <button
                type="button"
                onClick={() => loadPlan(focus, true)}
                disabled={loading || refreshing}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-brand-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 shadow-xs transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
                {refreshing ? "Đang gợi ý lại…" : "Gợi ý lại các bài tập"}
              </button>
            </div>
            {plan.profile_equipment.length > 0 ? (
              <p className="text-xs text-muted">
                <strong>Thiết bị hồ sơ:</strong> {plan.profile_equipment.join(", ")}
              </p>
            ) : null}
            {plan.safety_restrictions.length > 0 || plan.health_warnings.length > 0 ? (
              <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <ShieldAlert className="h-4 w-4" />
                  Lưu ý an toàn cá nhân hóa
                </div>
                {plan.safety_restrictions.map((r) => (
                  <p key={r} className="text-xs text-amber-800">
                    • {r}
                  </p>
                ))}
                {plan.health_warnings.map((w, idx) => (
                  <p key={`${w.id ?? "warn"}-${idx}`} className="text-xs text-amber-800">
                    • {w.message}
                  </p>
                ))}
              </div>
            ) : null}
          </div>

          {/* Grid: Selected Exercises + Live Muscle Map */}
          <div className="grid gap-5 lg:grid-cols-[1.35fr_0.95fr] lg:items-start">
            {/* Left: Selected Workout List & Set Controls */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Danh sách bài tập đã chọn ({selected.length} bài · {totalSets} set · ~{estimatedMinutes} phút)
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetToAi}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-muted hover:text-ink"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Khôi phục danh sách
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCatalog((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-xs font-medium text-white hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {showCatalog ? "Đóng danh sách" : "Chọn thêm bài tập"}
                  </button>
                </div>
              </div>

              {selected.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line p-5 text-center text-sm text-muted">
                  Chưa có bài tập nào. Bấm &ldquo;Chọn thêm bài tập&rdquo; hoặc &ldquo;Khôi phục danh sách&rdquo;.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {selected.map(({ exercise, sets }) => (
                    <li
                      key={exercise.id}
                      className="rounded-2xl border border-line bg-white p-3.5 shadow-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-sm text-ink">{exercise.name}</span>
                            <Badge tone={exercise.track === "calisthenics" ? "success" : "accent"}>
                              {exercise.track === "calisthenics"
                                ? "Calisthenics"
                                : exercise.track === "weights" || exercise.track === "weights_machines"
                                  ? "Tạ & Máy"
                                  : "Bổ trợ"}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted">
                            {exercise.equipment} · {exercise.default_reps} · ~
                            {Math.max(2, Math.round(sets * (exercise.est_min_per_set || 2.5)))} phút
                          </p>
                          <p className="text-xs text-ink/80">{exercise.notes}</p>
                          <ExerciseGuideLinks id={exercise.id} name={exercise.name} videoUrl={exercise.video_url} onOpen3D={setViewing3D} />
                        </div>

                        {/* Set Stepper + Remove */}
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center rounded-full border border-line bg-[#faf8f6] px-1 py-0.5">
                            <button
                              type="button"
                              aria-label={`Giảm set ${exercise.name}`}
                              onClick={() => updateSets(exercise.id, -1)}
                              disabled={sets <= 1}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-ink hover:bg-white disabled:opacity-40"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[52px] text-center text-xs font-bold text-ink">
                              {sets} set
                            </span>
                            <button
                              type="button"
                              aria-label={`Tăng set ${exercise.name}`}
                              onClick={() => updateSets(exercise.id, 1)}
                              disabled={sets >= 8}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-ink hover:bg-white disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            aria-label={`Bỏ bài ${exercise.name}`}
                            onClick={() => toggleExercise(exercise)}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Targeted muscle chips */}
                      <div className="flex flex-wrap gap-1">
                        {exercise.primary_muscles.map((m) => (
                          <span
                            key={m}
                            className="rounded-md bg-[#fef2f2] px-2 py-0.5 text-[11px] font-medium text-[#b91c1c]"
                          >
                            {MUSCLE_GROUP_LABELS[m] ?? m}
                          </span>
                        ))}
                        {exercise.secondary_muscles.map((m) => (
                          <span
                            key={m}
                            className="rounded-md bg-[#fffbeb] px-2 py-0.5 text-[11px] font-medium text-[#b45309]"
                          >
                            {MUSCLE_GROUP_LABELS[m] ?? m}
                          </span>
                        ))}
                      </div>
                      <ExerciseSourceLinks sources={exercise.sources} />
                    </li>
                  ))}
                </ul>
              )}

              {/* Save / Complete Button */}
              {selected.length > 0 ? (
                <div className="pt-1 space-y-2">
                  {saveError ? <p className="text-xs text-red-700">{saveError}</p> : null}
                  <Button
                    type="button"
                    loading={saving}
                    onClick={handleCompleteAndSave}
                    className="w-full sm:w-auto"
                  >
                    Hoàn thành &amp; Lưu buổi tập (~{estimatedMinutes} phút · {selected.length} bài)
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Right: Live Anatomical Muscle Map */}
            <div className="space-y-4">
              <MuscleBodyMap
                primaryMuscles={livePrimary}
                secondaryMuscles={liveSecondary}
                title="Nhóm cơ dự kiến rèn hôm nay"
                subtitle="Tự động cập nhật khi bạn thêm, bớt hoặc đổi bài tập."
              />

              {completedSummary ? (
                <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                    <div>
                      <h4 className="text-sm font-bold text-emerald-950">
                        Sau buổi tập — Đã lưu vào nhật ký!
                      </h4>
                      <p className="text-xs text-emerald-800 mt-0.5">
                        {completedSummary.exerciseCount} bài · {completedSummary.totalSets} set ·{" "}
                        <strong>{completedSummary.log.duration_min} phút</strong>
                      </p>
                    </div>
                  </div>
                  <MuscleBodyMap
                    compact
                    primaryMuscles={completedSummary.primary}
                    secondaryMuscles={completedSummary.secondary}
                    title="Nhóm cơ đã tập trong buổi vừa xong"
                    subtitle={completedSummary.log.activity_name}
                  />
                </div>
              ) : null}
            </div>
          </div>

          {/* Expandable Full Fundamental Catalog (Calisthenics + Weights/Machines) */}
          {showCatalog ? (
            <div className="rounded-2xl border border-line bg-[#faf8f6] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    Thư viện bài tập cơ bản (Calisthenics &amp; Tạ / Máy)
                  </h3>
                  <p className="text-xs text-muted">
                    Bấm để thêm hoặc bỏ bài tập khỏi buổi tập hôm nay (đã lọc các bài an toàn với hồ sơ của bạn).
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TRACK_FILTERS.map((tf) => (
                    <button
                      key={tf.value}
                      type="button"
                      onClick={() => setCatalogTrack(tf.value)}
                      className={cn(
                        "rounded-full px-3 py-1 text-xs font-medium",
                        catalogTrack === tf.value
                          ? "bg-brand-700 text-white"
                          : "border border-line bg-white text-muted hover:text-ink"
                      )}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {catalogExercises.map((ex) => {
                  const isSelected = selectedIds.has(ex.id);
                  // Thẻ là <div> chứa <button> (chọn bài) + <a> (hướng dẫn) cạnh nhau: không lồng <a> trong <button>
                  return (
                    <div
                      key={ex.id}
                      className={cn(
                        "flex flex-col rounded-xl border transition",
                        isSelected
                          ? "border-brand-500 bg-brand-50/70 ring-1 ring-brand-400"
                          : "border-line bg-white hover:border-brand-300"
                      )}
                    >
                    <button
                      type="button"
                      onClick={() => toggleExercise(ex)}
                      className="flex flex-1 flex-col justify-between rounded-xl p-3 text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">{ex.name}</span>
                        <Badge tone={isSelected ? "brand" : "neutral"}>
                          {isSelected ? "Đã chọn" : `+ ${ex.default_sets} set`}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {ex.equipment} · {ex.default_reps}
                      </p>
                      <p className="mt-1 text-xs text-ink/75">{ex.notes}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {ex.primary_muscles.map((m) => (
                          <span
                            key={m}
                            className="rounded bg-[#fef2f2] px-1.5 py-0.5 text-[10px] font-medium text-[#b91c1c]"
                          >
                            {MUSCLE_GROUP_LABELS[m] ?? m}
                          </span>
                        ))}
                      </div>
                    </button>
                    <div className="px-3 pb-2.5 space-y-1">
                      <ExerciseGuideLinks id={ex.id} name={ex.name} videoUrl={ex.video_url} onOpen3D={setViewing3D} />
                      <ExerciseSourceLinks sources={ex.sources} />
                    </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <ExerciseSourceLinks
            sources={plan.sources}
            note={plan.source_note}
            prefix="Nguồn tham khảo"
            className="border-t border-line/60 pt-3"
          />
        </>
      ) : null}
      {viewing3D && (
        <Exercise3DViewer exerciseName={viewing3D.name} entry={viewing3D.entry} onClose={close3D} />
      )}
    </section>
  );
}
