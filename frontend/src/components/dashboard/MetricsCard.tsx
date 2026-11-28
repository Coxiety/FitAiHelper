"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { safeHttpUrl } from "@/components/chat/ChatMarkdown";
import { ProfileInvite } from "@/components/dashboard/TodayCard";
import { formatNumber, profileMetricsApi, type HealthMetricReference, type ProfileMetrics } from "@/lib/progress";

/**
 * Thẻ "Chỉ số cơ thể": BMI (nhãn WHO và nhãn châu Á – Thái Bình Dương), BMR, TDEE, calo mục tiêu, macro, kèm
 * danh sách căn cứ tài liệu (bấm "Xem căn cứ" mới mở). Số liệu lấy nguyên từ GET /profile/metrics, không tự tính.
 * Ý tưởng thẻ và nội dung căn cứ lấy từ Coxiety/FitAiHelper@f097112 (HealthMetricsCard của Hai Dong Nguyen);
 * giao diện dựng lại theo kiểu thẻ hiện có. Cảnh báo theo bệnh đã hiện ở đầu trang (HealthNotice) nên không lặp lại.
 */
export function MetricsCard({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [metrics, setMetrics] = useState<ProfileMetrics | null>(null);
  const [error, setError] = useState("");
  const [showRefs, setShowRefs] = useState(false);

  useEffect(() => {
    profileMetricsApi.get().then(setMetrics).catch((err) => {
      if (err?.status === 401) return onUnauthorized();
      setError("Không tải được chỉ số cơ thể.");
    });
  }, [onUnauthorized]);

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6" aria-labelledby="metrics-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="metrics-title" className="text-base font-semibold text-ink">Chỉ số cơ thể</h2>
        <span className="text-xs text-muted">Tính theo công thức từ hồ sơ, không do AI ước lượng</span>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {!metrics && !error && <p className="text-sm text-muted">Đang tải…</p>}
      {metrics && !metrics.is_complete && <ProfileInvite missing={metrics.missing_fields} />}
      {metrics && metrics.is_complete && <MetricsGrid m={metrics} />}

      {metrics && metrics.references.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowRefs((v) => !v)}
            aria-expanded={showRefs}
            aria-controls="metrics-refs"
            className="inline-flex items-center gap-1 rounded-control text-sm font-medium text-brand-700 hover:text-brand-800 outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            {showRefs ? "Ẩn căn cứ" : `Xem căn cứ (${metrics.references.length})`}
            {showRefs ? <ChevronUp aria-hidden className="h-4 w-4" /> : <ChevronDown aria-hidden className="h-4 w-4" />}
          </button>
          {showRefs && (
            <ul id="metrics-refs" className="mt-3 grid gap-2 md:grid-cols-2">
              {metrics.references.map((r) => (
                <ReferenceItem key={r.key} r={r} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, unit, note }: { label: string; value: string; unit: string; note?: string }) {
  return (
    <div className="rounded-control border border-line bg-canvas px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold text-ink">
        {value} <span className="text-xs font-medium text-muted">{unit}</span>
      </p>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

const num = (v: number | null, digits: number) => (v === null ? "—" : formatNumber(v, digits));

function MetricsGrid({ m }: { m: ProfileMetrics }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="BMI"
          value={num(m.bmi, 1)}
          unit="kg/m²"
          note={`WHO: ${m.bmi_category ?? "—"} · Châu Á – Thái Bình Dương: ${m.bmi_asia_category ?? "—"}`}
        />
        <Stat label="BMR" value={num(m.bmr, 0)} unit="kcal/ngày" note="Mifflin-St Jeor" />
        <Stat label="TDEE" value={num(m.tdee, 0)} unit="kcal/ngày" note="BMR × hệ số vận động" />
        <Stat
          label="Calo mục tiêu"
          value={num(m.target_calories, 0)}
          unit="kcal/ngày"
          note={m.calorie_floor_applied ? "Đã nâng lên mức calo tối thiểu" : undefined}
        />
      </div>
      <p className="text-sm text-ink">
        Macro mục tiêu mỗi ngày: protein <strong>{num(m.protein_g, 0)} g</strong> · chất béo{" "}
        <strong>{num(m.fat_g, 0)} g</strong> · carb <strong>{num(m.carb_g, 0)} g</strong>.
      </p>
      <p className="text-xs text-muted">
        Nhãn châu Á – Thái Bình Dương chỉ là mức tham khảo về nguy cơ cho người châu Á, không phải chẩn đoán.
      </p>
    </div>
  );
}

function ReferenceItem({ r }: { r: HealthMetricReference }) {
  const href = safeHttpUrl(r.url);
  return (
    <li className="rounded-control border border-line bg-canvas px-4 py-3 text-sm">
      <p className="font-semibold text-ink">{r.metric}</p>
      <p className="mt-1 text-ink">{r.formula}</p>
      <p className="mt-1 text-muted">
        {r.authors_org} ({r.year}) — <em>{r.source_title}</em>
      </p>
      <p className="mt-1">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-800"
          >
            {r.identifier}
            <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            <span className="sr-only">(mở trong thẻ mới)</span>
          </a>
        ) : (
          <span className="text-muted">{r.identifier}</span>
        )}
      </p>
      <p className="mt-1 text-xs text-muted">{r.notes}</p>
    </li>
  );
}
