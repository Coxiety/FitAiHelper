"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Flame, Plus } from "lucide-react";

import { MuscleBodyMap } from "@/components/training/MuscleBodyMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api-client";
import { fullDate } from "@/lib/progress";
import {
  friendlyTrainingError,
  MUSCLE_GROUP_LABELS,
  trainingExtrasApi,
  type CalendarDaySummary,
  type MuscleGroupCode,
  type TrainingCalendar,
} from "@/lib/training-extras";
import { cn } from "@/lib/utils";

interface TrainingCalendarSectionProps {
  refreshKey?: number;
  onWorkoutLogged: () => void;
  onUnauthorized: () => void;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function shiftMonth(monthStr: string, delta: number): string {
  const [yStr, mStr] = monthStr.split("-");
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function currentMonthVn(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function buildMonthCells(monthStr: string): (string | null)[] {
  const [yStr, mStr] = monthStr.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const first = new Date(year, monthIdx, 1);
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const mondayFirstOffset = (first.getDay() + 6) % 7; // T2=0 .. CN=6
  const cells: (string | null)[] = Array(mondayFirstOffset).fill(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${monthStr}-${String(d).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function TrainingCalendarSection({
  refreshKey = 0,
  onWorkoutLogged,
  onUnauthorized,
}: TrainingCalendarSectionProps) {
  const [month, setMonth] = useState<string>(currentMonthVn);
  const [data, setData] = useState<TrainingCalendar | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState<string>("");

  // Form đánh dấu nhanh ngày đã tập
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("Buổi tập hoàn thành");
  const [quickMinutes, setQuickMinutes] = useState("30");
  const [savingQuick, setSavingQuick] = useState(false);
  const [quickError, setQuickError] = useState("");

  const loadCalendar = useCallback(
    (targetMonth: string) => {
      setLoading(true);
      setError("");
      trainingExtrasApi
        .calendar(targetMonth)
        .then((res) => {
          setData(res);
          setSelectedDate((prev) => {
            if (prev && prev.startsWith(res.month)) return prev;
            if (res.today.startsWith(res.month)) return res.today;
            return `${res.month}-01`;
          });
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            onUnauthorized();
            return;
          }
          setError(friendlyTrainingError(err, "Không tải được lịch tập luyện."));
        })
        .finally(() => setLoading(false));
    },
    [onUnauthorized]
  );

  useEffect(() => {
    loadCalendar(month);
  }, [month, refreshKey, loadCalendar]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDaySummary>();
    for (const d of data?.days ?? []) {
      map.set(d.date, d);
    }
    return map;
  }, [data]);

  const cells = useMemo(() => buildMonthCells(month), [month]);
  const selectedDay = selectedDate ? byDate.get(selectedDate) ?? null : null;
  const isFutureBeyondAllowed = Boolean(data && selectedDate && selectedDate > data.today);

  const handleQuickMarkDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) return;
    const mins = Math.max(1, Math.min(600, Number(quickMinutes) || 30));
    const title = quickTitle.trim() || "Buổi tập hoàn thành";
    setSavingQuick(true);
    setQuickError("");
    try {
      await trainingExtrasApi.createWorkout({
        activity_name: title,
        duration_min: mins,
        category: "strength",
        intensity: "moderate",
        trained_on: selectedDate,
        notes: "Đánh dấu trực tiếp từ Lịch tập luyện",
      });
      setQuickOpen(false);
      loadCalendar(month);
      onWorkoutLogged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setQuickError(friendlyTrainingError(err, "Không đánh dấu được ngày tập."));
    } finally {
      setSavingQuick(false);
    }
  };

  const [yLabel, mLabel] = month.split("-");

  return (
    <section
      aria-labelledby="training-calendar-title"
      className="rounded-3xl border border-line/75 bg-surface/90 p-5 sm:p-6 shadow-card backdrop-blur-md space-y-5"
    >
      {/* Header & Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 pb-3.5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-600/15 text-emerald-700"
          >
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <h2 id="training-calendar-title" className="text-lg font-bold tracking-tight text-ink">
              Lịch Tập Luyện &amp; Điểm Danh Theo Tháng
            </h2>
            <p className="text-xs sm:text-sm text-muted">
              Các ngày có chấm xanh ✓ là ngày bạn đã hoàn thành buổi tập (tự do, AI hoặc chương trình).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-full border border-line bg-white px-2 py-1">
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="rounded-full p-1 text-muted hover:bg-gray-100 hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[112px] text-center text-sm font-semibold text-ink">
            Tháng {Number(mLabel)} / {yLabel}
          </span>
          <button
            type="button"
            aria-label="Tháng sau"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="rounded-full p-1 text-muted hover:bg-gray-100 hover:text-ink"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Stats Row */}
      {data ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
            <p className="text-[11px] font-medium text-emerald-800">Ngày đã tập</p>
            <p className="mt-0.5 text-lg font-bold text-emerald-950">{data.trained_days_count} ngày</p>
          </div>
          <div className="rounded-2xl border border-line bg-white p-3">
            <p className="text-[11px] font-medium text-muted">Tổng buổi trong tháng</p>
            <p className="mt-0.5 text-lg font-bold text-ink">{data.total_sessions} buổi</p>
          </div>
          <div className="rounded-2xl border border-line bg-white p-3">
            <p className="text-[11px] font-medium text-muted">Tổng thời gian</p>
            <p className="mt-0.5 text-lg font-bold text-ink">{data.total_minutes} phút</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
            <p className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
              <Flame className="h-3.5 w-3.5" />
              Chuỗi liên tiếp
            </p>
            <p className="mt-0.5 text-lg font-bold text-amber-950">{data.current_streak_days} ngày</p>
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      {loading && !data ? (
        <p className="text-sm text-muted">Đang tải lịch tập luyện…</p>
      ) : null}

      {/* Calendar Grid + Selected Day Panel */}
      {data ? (
        <div className="grid gap-5 lg:grid-cols-[1.2fr_0.95fr] lg:items-start">
          {/* Monthly Grid */}
          <div className="rounded-2xl border border-line bg-white p-3.5">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-muted pb-2">
              {WEEKDAYS.map((wd) => (
                <div key={wd}>{wd}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {cells.map((iso, idx) => {
                if (!iso) {
                  return <div key={`empty-${idx}`} className="h-12 sm:h-14" />;
                }
                const dayNum = Number(iso.slice(8, 10));
                const summary = byDate.get(iso);
                const trained = Boolean(summary && summary.sessions_count > 0);
                const isToday = iso === data.today;
                const isSelected = iso === selectedDate;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      setSelectedDate(iso);
                      setQuickOpen(false);
                      setQuickError("");
                    }}
                    aria-label={`Ngày ${dayNum}${trained ? ", đã tập" : ""}`}
                    className={cn(
                      "relative flex h-12 sm:h-14 flex-col items-center justify-center rounded-xl border text-xs transition",
                      trained
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950 font-semibold"
                        : "border-line/70 bg-[#faf8f6] text-ink hover:border-brand-300",
                      isToday && "ring-1 ring-brand-600",
                      isSelected && "ring-2 ring-brand-700 border-brand-700 shadow-xs"
                    )}
                  >
                    <span>{dayNum}</span>
                    {trained ? (
                      <span className="mt-0.5 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                        <Check className="h-2.5 w-2.5" />
                        {summary && summary.sessions_count > 1 ? summary.sessions_count : ""}
                      </span>
                    ) : isToday ? (
                      <span className="mt-0.5 text-[9px] font-medium text-brand-700">Hôm nay</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Detail */}
          <div className="rounded-2xl border border-line bg-[#faf8f6] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  {selectedDate ? fullDate(selectedDate) : "Chọn một ngày"}
                </h3>
                <p className="text-xs text-muted">
                  {selectedDay
                    ? `Đã tập ${selectedDay.sessions_count} buổi · ${selectedDay.total_minutes} phút`
                    : "Chưa có buổi tập nào được ghi nhận trong ngày này."}
                </p>
              </div>
              {!isFutureBeyondAllowed ? (
                <button
                  type="button"
                  onClick={() => setQuickOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Đánh dấu đã tập
                </button>
              ) : null}
            </div>

            {quickOpen ? (
              <form
                onSubmit={handleQuickMarkDay}
                className="rounded-xl border border-brand-200 bg-white p-3 space-y-2.5"
              >
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink">Tên buổi tập / bài tập</label>
                  <input
                    type="text"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="VD: Chống đẩy & Squat hoặc Chạy bộ"
                    className="w-full rounded-lg border border-line px-2.5 py-1.5 text-sm text-ink outline-none focus:border-brand-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink">Thời lượng (phút)</label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={quickMinutes}
                    onChange={(e) => setQuickMinutes(e.target.value)}
                    className="w-full rounded-lg border border-line px-2.5 py-1.5 text-sm text-ink outline-none focus:border-brand-600"
                  />
                </div>
                {quickError ? <p className="text-xs text-red-700">{quickError}</p> : null}
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setQuickOpen(false)}>
                    Huỷ
                  </Button>
                  <Button type="submit" size="sm" loading={savingQuick}>
                    Lưu &amp; Đánh dấu
                  </Button>
                </div>
              </form>
            ) : null}

            {selectedDay ? (
              <div className="space-y-3">
                <ul className="space-y-2">
                  {selectedDay.entries.map((entry) => (
                    <li key={entry.id} className="rounded-xl border border-line bg-white p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-sm font-semibold text-ink">{entry.title}</span>
                        <Badge tone={entry.source === "program" ? "brand" : "success"}>
                          {entry.source === "program" ? "Chương trình" : `${entry.duration_min} phút`}
                        </Badge>
                      </div>
                      {entry.notes ? <p className="text-xs text-muted">{entry.notes}</p> : null}
                      {entry.muscle_groups.length > 0 ? (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {entry.muscle_groups.map((m) => (
                            <span
                              key={m}
                              className="rounded bg-[#fef2f2] px-1.5 py-0.5 text-[10px] font-medium text-[#b91c1c]"
                            >
                              {MUSCLE_GROUP_LABELS[m as MuscleGroupCode] ?? m}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {selectedDay.muscle_groups.length > 0 ? (
                  <MuscleBodyMap
                    compact
                    primaryMuscles={selectedDay.muscle_groups}
                    title="Nhóm cơ đã rèn trong ngày"
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
