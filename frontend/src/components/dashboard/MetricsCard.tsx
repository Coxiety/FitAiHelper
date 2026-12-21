"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, ExternalLink, Pencil } from "lucide-react";
import { safeHttpUrl } from "@/components/chat/ChatMarkdown";
import { ProfileInvite } from "@/components/dashboard/TodayCard";
import { cn } from "@/lib/utils";
import {
  ATWATER,
  activeBmiBand,
  bmiBandRange,
  bmiBandWidths,
  bmiMarkerPct,
  formatNumber,
  macroSplit,
  profileMetricsApi,
  type BmiBand,
  type BmiLevel,
  type BmiScale,
  type BmiScaleKey,
  type HealthMetricReference,
  type ProfileMetrics,
} from "@/lib/progress";

/**
 * Khối "Chỉ số sức khỏe" của trang Tổng quan: BMI, BMR, TDEE, calo mục tiêu; hàng hai ô "Thang phân loại BMI trực
 * quan" (chuyển WHO Châu Á / Quốc tế) và "Phân bổ macro mục tiêu"; dưới cùng là bảng căn cứ tài liệu (thu gọn được).
 * Mọi số lấy nguyên từ GET /profile/metrics; ngưỡng thang BMI cũng lấy từ API (bmi_scales), giao diện không tự đặt
 * ngưỡng hay tính lại chỉ số. Ý tưởng thẻ và căn cứ từ Coxiety/FitAiHelper@f097112; bố cục hai khối trực quan tham
 * khảo Coxiety/FitAiHelper@dd1b41f (HealthMetricsCard của Hai Dong Nguyen), dựng lại theo kiểu thẻ và màu của dự án.
 */
/** `reloadKey` đổi (ví dụ sau khi ghi cân nặng) → tải lại chỉ số; thang BMI và bảng căn cứ đang chọn giữ nguyên. */
export function MetricsCard({ onUnauthorized, reloadKey = 0 }: { onUnauthorized: () => void; reloadKey?: number }) {
  const [metrics, setMetrics] = useState<ProfileMetrics | null>(null);
  const [error, setError] = useState("");
  // Bảng căn cứ ĐÓNG mỗi lần vào trang (không lưu trạng thái); thang BMI, macro và dòng cảnh báo vẫn luôn hiện
  const [showRefs, setShowRefs] = useState(false);
  const [scaleKey, setScaleKey] = useState<BmiScaleKey>("asia");

  useEffect(() => {
    setError("");
    profileMetricsApi.get().then(setMetrics).catch((err) => {
      if (err?.status === 401) return onUnauthorized();
      setError("Không tải được chỉ số sức khỏe.");
    });
  }, [onUnauthorized, reloadKey]);

  const refCount = metrics?.references.length ?? 0;

  return (
    <section className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5" aria-labelledby="metrics-title">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="metrics-title" className="text-base font-semibold text-ink">Chỉ số sức khỏe</h2>
          <p className="mt-0.5 text-xs text-muted">Tính theo công thức từ hồ sơ, không do AI ước lượng</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {/* Sửa lại hồ sơ ở 3 bước onboarding (form điền sẵn dữ liệu cũ); lưu xong về Dashboard, thẻ tự tải lại */}
          <Link
            href="/onboarding"
            className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50 hover:text-brand-800 outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            <Pencil aria-hidden className="h-4 w-4" />
            Chỉnh hồ sơ
          </Link>
          {refCount > 0 && (
            <button
              type="button"
              onClick={() => setShowRefs((v) => !v)}
              aria-expanded={showRefs}
              aria-controls="metrics-refs"
              className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50 hover:text-brand-800 outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              {showRefs ? "Ẩn căn cứ tài liệu" : "Xem căn cứ tài liệu"}
              {showRefs ? <ChevronUp aria-hidden className="h-4 w-4" /> : <ChevronDown aria-hidden className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {!metrics && !error && <p className="text-sm text-muted">Đang tải…</p>}
      {metrics && !metrics.is_complete && <ProfileInvite missing={metrics.missing_fields} />}
      {metrics && metrics.is_complete && <MetricsBody m={metrics} scaleKey={scaleKey} onScale={setScaleKey} />}

      {metrics && showRefs && refCount > 0 && (
        <div id="metrics-refs" className="mt-4 border-t border-line pt-3">
          <h3 className="mb-2 text-sm font-semibold text-ink">Tài liệu căn cứ cho từng chỉ số ({refCount} nguồn)</h3>
          <ul className="grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
            {metrics.references.map((r) => (
              <ReferenceItem key={r.key} r={r} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, unit, note }: { label: string; value: string; unit: string; note?: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col rounded-control border border-line bg-canvas p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums text-ink">
        {value} <span className="text-xs font-medium text-muted">{unit}</span>
      </p>
      {note && <div className="mt-auto pt-1 text-xs text-muted">{note}</div>}
    </div>
  );
}

const num = (v: number | null, digits: number) => (v === null ? "—" : formatNumber(v, digits));

// Lớp tĩnh theo level (Tailwind cần thấy nguyên chuỗi), màu là token --color-bmi-* trong globals.css.
const LEVEL_BG: Record<BmiLevel, string> = {
  under: "bg-bmi-under",
  normal: "bg-bmi-normal",
  risk: "bg-bmi-risk",
  high: "bg-bmi-high",
};
const LEVEL_BADGE: Record<BmiLevel, string> = {
  under: "bg-bmi-under/10 ring-bmi-under/50",
  normal: "bg-bmi-normal/10 ring-bmi-normal/50",
  risk: "bg-bmi-risk/15 ring-bmi-risk/60",
  high: "bg-bmi-high/10 ring-bmi-high/50",
};

/** Huy hiệu mức BMI: chấm màu của mức + chữ ink (đủ tương phản trên mọi nền nhạt). */
function BmiBadge({ band }: { band: BmiBand }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium text-ink ring-1 ring-inset",
        LEVEL_BADGE[band.level]
      )}
    >
      <span aria-hidden className={cn("h-2 w-2 rounded-full", LEVEL_BG[band.level])} />
      {band.label}
    </span>
  );
}

function MetricsBody({
  m,
  scaleKey,
  onScale,
}: {
  m: ProfileMetrics;
  scaleKey: BmiScaleKey;
  onScale: (k: BmiScaleKey) => void;
}) {
  const scale = m.bmi_scales.find((s) => s.key === scaleKey) ?? null;
  const label = scaleKey === "asia" ? m.bmi_asia_category : m.bmi_category;
  const band = scale ? activeBmiBand(scale, m.bmi, label) : null;
  return (
    <div className="space-y-3">
      {/* items-stretch: 4 ô cao bằng ô cao nhất; trong ô, số ở trên, ghi chú dồn đáy (mt-auto) nên không trống giữa */}
      <div className="grid items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="BMI"
          value={num(m.bmi, 1)}
          unit="kg/m²"
          note={
            <div className="space-y-1">
              {band && <BmiBadge band={band} />}
              <p>
                WHO: {m.bmi_category ?? "—"} · Châu Á – Thái Bình Dương: {m.bmi_asia_category ?? "—"}
              </p>
            </div>
          }
        />
        <Stat label="BMR" value={num(m.bmr, 0)} unit="kcal/ngày" note="Mifflin-St Jeor" />
        <Stat label="TDEE" value={num(m.tdee, 0)} unit="kcal/ngày" note="BMR × hệ số vận động" />
        <Stat
          label="Calo mục tiêu"
          value={num(m.target_calories, 0)}
          unit="kcal/ngày"
          note={
            // API không trả mục tiêu tập luyện → câu trung tính (backend: TDEE × hệ số mục tiêu, có sàn an toàn)
            m.calorie_floor_applied
              ? "Đã nâng lên mức calo tối thiểu"
              : "Điều chỉnh theo mục tiêu cân nặng, không dưới ngưỡng sàn an toàn"
          }
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <BmiScaleBlock m={m} scale={scale} band={band} scaleKey={scaleKey} onScale={onScale} />
        <MacroBlock m={m} />
      </div>

      <p className="text-xs text-muted">
        Nhãn châu Á – Thái Bình Dương chỉ là mức tham khảo về nguy cơ cho người châu Á, không phải chẩn đoán.
      </p>
    </div>
  );
}

const SCALE_OPTIONS: { key: BmiScaleKey; label: string }[] = [
  { key: "asia", label: "WHO Châu Á (VN)" },
  { key: "global", label: "Quốc tế" },
];

function BmiScaleBlock({
  m,
  scale,
  band,
  scaleKey,
  onScale,
}: {
  m: ProfileMetrics;
  scale: BmiScale | null;
  band: BmiBand | null;
  scaleKey: BmiScaleKey;
  onScale: (k: BmiScaleKey) => void;
}) {
  return (
    <div className="rounded-control border border-line bg-canvas p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">Thang phân loại BMI trực quan</h3>
        <div className="flex gap-1" role="group" aria-label="Chọn chuẩn phân loại BMI">
          {SCALE_OPTIONS.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => onScale(o.key)}
              aria-pressed={o.key === scaleKey}
              className={cn(
                "rounded-control px-2.5 py-1 text-xs font-medium transition-colors",
                "outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1",
                o.key === scaleKey ? "bg-brand-700 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {!scale || m.bmi === null ? (
        <p className="text-sm text-muted">Chưa đủ dữ liệu để vẽ thang BMI.</p>
      ) : (
        <>
          <div
            className="relative px-1 pt-7"
            role="img"
            aria-label={`Thang BMI ${scale.name}: BMI ${formatNumber(m.bmi, 1)}${
              band ? `, mức ${band.label} (${bmiBandRange(band)})` : ""
            }`}
          >
            <div
              aria-hidden
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: `${bmiMarkerPct(m.bmi)}%` }}
            >
              <span className="rounded-md bg-ink px-1.5 py-0.5 text-xs font-bold tabular-nums text-white">
                {formatNumber(m.bmi, 1)}
              </span>
              <span className="h-2 w-0.5 bg-ink" />
            </div>
            <div aria-hidden className="flex h-3 w-full overflow-hidden rounded-full">
              {scale.bands.map((b, i) => (
                <div
                  key={b.level}
                  className={cn(LEVEL_BG[b.level], b.level === band?.level ? "" : "opacity-60")}
                  style={{ width: `${bmiBandWidths(scale)[i]}%` }}
                />
              ))}
            </div>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {scale.bands.map((b) => (
              <li key={b.level} className="flex items-center gap-1.5">
                <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", LEVEL_BG[b.level])} />
                <span className={cn("text-ink", b.level === band?.level && "font-semibold")}>{b.label}</span>
                <span className="text-muted">({bmiBandRange(b)})</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Thang vẽ từ BMI 14 đến 35; ngoài khoảng này chấm nằm ở mép.</p>
        </>
      )}
    </div>
  );
}

const MACRO_ROWS = [
  { key: "protein", label: "Protein", dot: "bg-macro-protein" },
  { key: "fat", label: "Chất béo", dot: "bg-macro-fat" },
  { key: "carb", label: "Carb", dot: "bg-macro-carb" },
] as const;

function MacroBlock({ m }: { m: ProfileMetrics }) {
  const split = macroSplit(m.protein_g, m.fat_g, m.carb_g);
  const diff = split && m.target_calories !== null ? split.totalKcal - m.target_calories : 0;
  return (
    <div className="rounded-control border border-line bg-canvas p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">Phân bổ macro mục tiêu</h3>
        <span className="text-xs text-muted">
          Atwater {ATWATER.protein}-{ATWATER.fat}-{ATWATER.carb} kcal/g
        </span>
      </div>
      {!split ? (
        <p className="text-sm text-muted">Chưa đủ dữ liệu để chia macro.</p>
      ) : (
        <>
          <div
            className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100"
            role="img"
            aria-label={`Protein ${split.protein.pct}%, chất béo ${split.fat.pct}%, carb ${split.carb.pct}% calo`}
          >
            {MACRO_ROWS.map((r) => (
              <div key={r.key} className={r.dot} style={{ width: `${split[r.key].pct}%` }} />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-3 gap-2">
            {MACRO_ROWS.map((r) => (
              <li key={r.key} className="rounded-control border border-line bg-surface px-3 py-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
                  <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", r.dot)} />
                  {r.label}
                </span>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                  {formatNumber(split[r.key].grams, 0)} g{" "}
                  <span className="text-xs font-medium text-muted">· {split[r.key].pct}%</span>
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            % tính trên tổng {formatNumber(split.totalKcal, 0)} kcal của 3 chất (protein ×{ATWATER.protein}, béo ×
            {ATWATER.fat}, carb ×{ATWATER.carb} kcal/g).
            {diff !== 0 &&
              m.target_calories !== null &&
              ` Calo mục tiêu ${formatNumber(m.target_calories, 0)} kcal; lệch ${formatNumber(Math.abs(diff), 0)} kcal do làm tròn số gam.`}
          </p>
        </>
      )}
    </div>
  );
}

function ReferenceItem({ r }: { r: HealthMetricReference }) {
  const href = safeHttpUrl(r.url);
  return (
    <li className="rounded-control border border-line bg-canvas p-3 text-xs">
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
            <ExternalLink aria-hidden className="h-3 w-3" />
            <span className="sr-only">(mở trong thẻ mới)</span>
          </a>
        ) : (
          <span className="text-muted">{r.identifier}</span>
        )}
      </p>
      <p className="mt-1 text-muted">{r.notes}</p>
    </li>
  );
}
