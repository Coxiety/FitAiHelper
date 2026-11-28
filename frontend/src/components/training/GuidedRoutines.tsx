"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, ShieldAlert, Timer, Wind } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PoseIllustration } from "@/components/training/PoseIllustration";
import {
  GUIDED_CONTENT_NOTE,
  GUIDED_ROUTINES,
  PHASE_COLORS,
  breathingTick,
  initialBreathing,
  orbScale,
  type GuidedRoutine,
} from "@/lib/guidedRoutines";
import { cn } from "@/lib/utils";

/**
 * Bài thở và giãn cơ có hướng dẫn (trang Tập luyện, dưới danh sách chương trình). Chỉ chạy trên trình duyệt,
 * không gọi API, không lưu gì.
 * Chép tay và chỉnh từ Coxiety/FitAiHelper@f097112 (Hai Dong Nguyen), GuidedRoutinesSection.tsx. Khác bản gốc:
 * bỏ nút "Lưu buổi tập" (chưa có nhật ký tập tự do); bộ đếm dùng hàm thuần trong lib/guidedRoutines.ts (không
 * gọi setState lồng nhau); bước chỉ được đánh dấu xong khi đếm hết giờ (bấm "Bước tiếp" không đánh dấu); giao
 * diện theo kiểu thẻ hiện có; có nhãn "Nội dung do nhóm soạn, chưa có nguồn"; không cảnh báo theo nhóm bệnh.
 */
export function GuidedRoutines() {
  const [selectedId, setSelectedId] = useState(GUIDED_ROUTINES[0].id);
  const routine = GUIDED_ROUTINES.find((r) => r.id === selectedId) ?? GUIDED_ROUTINES[0];

  return (
    <section className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6" aria-labelledby="guided-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="guided-title" className="flex items-center gap-2 text-base font-semibold text-ink">
          <Wind aria-hidden className="h-5 w-5 text-brand-700" />
          Bài thở và giãn cơ có hướng dẫn
        </h2>
        <span className="text-xs text-muted">{GUIDED_CONTENT_NOTE}</span>
      </div>
      <p className="text-sm text-muted">Làm theo nhịp đếm và hình minh họa ngay trên trang, không cần video.</p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Chọn bài">
        {GUIDED_ROUTINES.map((item) => {
          const active = item.id === routine.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              aria-pressed={active}
              className={cn(
                "flex flex-col items-start rounded-control border p-3 text-left transition-colors outline-none",
                "focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1",
                active ? "border-brand-600 bg-brand-50" : "border-line bg-surface hover:bg-canvas"
              )}
            >
              <span className="text-sm font-semibold text-ink">{item.title}</span>
              <span className="mt-1 text-xs text-muted">{item.subtitle}</span>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-ink">
                <Timer aria-hidden className="h-3.5 w-3.5" /> {item.durationLabel}
              </span>
            </button>
          );
        })}
      </div>

      {routine.kind === "breathing" ? (
        <BreathingPlayer key={routine.id} routine={routine} />
      ) : (
        <StepPlayer key={routine.id} routine={routine} />
      )}
    </section>
  );
}

function SetupBox({ routine }: { routine: GuidedRoutine }) {
  return (
    <div className="rounded-control border border-line bg-surface p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Chuẩn bị</p>
      <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-ink">
        {routine.setupSteps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted">{routine.useWhen}</p>
    </div>
  );
}

function BreathingPlayer({ routine }: { routine: GuidedRoutine }) {
  const phases = routine.phases ?? [];
  const totalCycles = routine.cycles ?? 1;
  const [running, setRunning] = useState(false);
  const [state, setState] = useState(() => initialBreathing(routine));

  useEffect(() => {
    if (!running || state.finished) return;
    const id = setInterval(() => setState((s) => breathingTick(routine, s)), 1000);
    return () => clearInterval(id);
  }, [running, state.finished, routine]);

  useEffect(() => {
    if (state.finished) setRunning(false);
  }, [state.finished]);

  const reset = () => {
    setRunning(false);
    setState(initialBreathing(routine));
  };

  const phase = phases[state.phaseIdx];
  const color = phase ? PHASE_COLORS[phase.key] : PHASE_COLORS.rest;

  return (
    <div className="grid gap-4 rounded-control border border-line bg-canvas p-4 lg:grid-cols-12">
      <div className="flex flex-col items-center rounded-control border border-line bg-surface p-4 lg:col-span-5">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">
          {state.finished ? "Đã xong bài thở" : `Chu kỳ ${state.cycle} / ${totalCycles}`}
        </span>
        <div className="relative my-4 flex h-44 w-44 items-center justify-center">
          <div
            aria-hidden
            className="absolute inset-0 rounded-full transition-transform duration-700 ease-in-out motion-reduce:transition-none"
            style={{
              transform: `scale(${orbScale(routine, state)})`,
              backgroundColor: `${color}1f`,
              border: `3px solid ${color}`,
            }}
          />
          <div className="relative text-center" aria-live="polite">
            <p className="text-sm font-semibold text-ink">{state.finished ? "Hoàn thành" : phase?.label}</p>
            <p className="mt-1 text-4xl font-bold text-ink">{state.finished ? "✓" : `${state.secondsLeft}s`}</p>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap justify-center gap-1.5">
          {phases.map((p, idx) => {
            const on = idx === state.phaseIdx && !state.finished;
            return (
              <span
                key={p.key}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                  on ? "border-ink bg-ink text-white" : "border-line bg-canvas text-muted"
                )}
              >
                {p.label} ({p.seconds}s)
              </span>
            );
          })}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {!state.finished && (
            <Button type="button" size="sm" onClick={() => setRunning((r) => !r)}>
              {running ? <Pause aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}
              <span className="ml-1">{running ? "Tạm dừng" : "Bắt đầu"}</span>
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={reset}>
            <RotateCcw aria-hidden className="h-4 w-4" />
            <span className="ml-1">Đặt lại</span>
          </Button>
        </div>
      </div>

      <div className="space-y-3 lg:col-span-7">
        <div className="rounded-control border border-line bg-surface p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Pha hiện tại</p>
          <p className="mt-1 text-sm text-ink">
            {state.finished
              ? "Bạn đã làm đủ các chu kỳ. Hãy thở tự nhiên vài nhịp trước khi đứng dậy."
              : phase?.instruction}
          </p>
        </div>
        <SetupBox routine={routine} />
      </div>
    </div>
  );
}

function StepPlayer({ routine }: { routine: GuidedRoutine }) {
  const steps = routine.steps ?? [];
  const [stepIdx, setStepIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(steps[0]?.durationSec ?? 0);
  const [running, setRunning] = useState(false);
  const [doneSteps, setDoneSteps] = useState<number[]>([]);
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
    <div className="space-y-4 rounded-control border border-line bg-canvas p-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Các bước">
        {steps.map((s, i) => {
          const current = i === stepIdx;
          const done = doneSteps.includes(i);
          return (
            <button
              key={s.title}
              type="button"
              onClick={() => goTo(i)}
              aria-current={current ? "step" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium outline-none",
                "focus-visible:ring-2 focus-visible:ring-brand-600",
                current
                  ? "border-brand-700 bg-brand-700 text-white"
                  : done
                    ? "border-brand-200 bg-brand-50 text-brand-800"
                    : "border-line bg-surface text-muted hover:text-ink"
              )}
            >
              <span>{done ? "✓" : `${i + 1}.`}</span>
              <span className="max-w-[160px] truncate">{s.title}</span>
            </button>
          );
        })}
      </div>
      {allDone && <p className="text-sm font-medium text-brand-800">Bạn đã làm xong tất cả các bước.</p>}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col items-center rounded-control border border-line bg-surface p-4 lg:col-span-5">
          <div className="flex w-full items-center justify-between text-xs text-muted">
            <span className="font-semibold uppercase tracking-wide">
              Bước {stepIdx + 1} / {steps.length}
            </span>
            <span>{step.durationSec} giây</span>
          </div>
          <div className="my-3">
            <PoseIllustration pose={step.pose} label={step.title} />
          </div>
          <div className="w-full space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">Thời gian còn lại</span>
              <span className="text-2xl font-bold text-ink" aria-live="polite">
                {secondsLeft === 0 ? "Xong ✓" : `${secondsLeft}s`}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-gray-100"
              role="progressbar"
              aria-label="Thời gian của bước"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-brand-600 transition-all duration-500" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (secondsLeft === 0) setSecondsLeft(step.durationSec);
                  setRunning((r) => !r);
                }}
              >
                {running ? <Pause aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}
                <span className="ml-1">{running ? "Tạm dừng" : secondsLeft === 0 ? "Làm lại bước này" : "Bắt đầu đếm"}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(step.durationSec);
                }}
              >
                <RotateCcw aria-hidden className="h-4 w-4" />
                <span className="ml-1">Đặt lại</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-3 lg:col-span-7">
          <div className="rounded-control border border-line bg-surface p-3">
            <h3 className="text-base font-semibold text-ink">{step.title}</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink">
              {step.instructions.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-control border border-line bg-surface p-3 text-sm">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                <Wind aria-hidden className="h-3.5 w-3.5" /> Nhịp thở gợi ý
              </p>
              <p className="mt-1 text-ink">{step.breathingCue}</p>
            </div>
            <div className="rounded-control border border-accent-200 bg-accent-50 p-3 text-sm">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-accent-900">
                <ShieldAlert aria-hidden className="h-3.5 w-3.5" /> Lưu ý an toàn
              </p>
              <p className="mt-1 text-accent-900">{step.safetyTip}</p>
            </div>
          </div>
          <SetupBox routine={routine} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={stepIdx === 0} onClick={() => goTo(stepIdx - 1)}>
              <ChevronLeft aria-hidden className="h-4 w-4" />
              <span className="ml-1">Bước trước</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={stepIdx >= steps.length - 1}
              onClick={() => goTo(stepIdx + 1)}
            >
              <span className="mr-1">Bước tiếp</span>
              <ChevronRight aria-hidden className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
