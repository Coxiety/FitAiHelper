"use client";

import { Button } from "@/components/ui/Button";
import { ProfileInvite } from "@/components/dashboard/TodayCard";
import { fullDate, type WeeklyReport } from "@/lib/progress";

interface WeeklyReportCardProps {
  report: WeeklyReport;
  canGoNext: boolean;
  busy: boolean;
  onPrev: () => void;
  onNext: () => void;
}

/** Báo cáo tuần lịch (thứ Hai → Chủ nhật). Nhận xét do server tạo, chỉ nêu số liệu. */
export function WeeklyReportCard({ report, canGoNext, busy, onPrev, onNext }: WeeklyReportCardProps) {
  return (
    <section className="flex h-full flex-col rounded-card border border-line bg-surface p-4 shadow-card sm:p-5" aria-labelledby="weekly-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="weekly-title" className="text-base font-semibold text-ink">
          Báo cáo tuần {fullDate(report.week_start)} – {fullDate(report.week_end)}
          {report.is_partial_week && <span className="ml-2 text-sm font-normal text-muted">(tuần chưa kết thúc)</span>}
        </h2>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" className="text-sm" onClick={onPrev} disabled={busy} aria-label="Tuần trước">
            ← Tuần trước
          </Button>
          <Button size="sm" variant="secondary" className="text-sm" onClick={onNext} disabled={busy || !canGoNext} aria-label="Tuần sau">
            Tuần sau →
          </Button>
        </div>
      </div>
      <p className="mb-2 text-sm text-muted">
        Ngày có nhật ký: <strong>{report.logged_days}/{report.days_counted}</strong>
        {report.is_partial_week && ` (tính ${report.days_elapsed} ngày đã qua)`}
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
        {report.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      {/* Dòng trạng thái dồn đáy thẻ khi thẻ được kéo cao bằng Tập luyện tuần này */}
      {(report.missing_days.length > 0 || !report.is_complete) && (
        <div className="mt-auto space-y-3 pt-2">
          {report.missing_days.length > 0 && (
            <p className="text-sm text-muted">Ngày chưa có nhật ký: {report.missing_days.map(fullDate).join(", ")}</p>
          )}
          {!report.is_complete && <ProfileInvite missing={report.missing_fields} />}
        </div>
      )}
    </section>
  );
}
