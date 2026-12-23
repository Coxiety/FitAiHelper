"use client";

import { shortDate } from "@/lib/progress";

const W = 720;
const H = 180;
const PAD = { top: 12, right: 12, bottom: 26, left: 36 };

export interface DailySeries {
  label: string;
  /** Màu SVG (hex) và lớp Tailwind tương ứng cho chú giải */
  color: string;
  legendClass: string;
  values: number[];
}

interface Props {
  dates: string[];
  series: DailySeries[];
  /** Mô tả cho trình đọc màn hình, ví dụ "Người dùng mới theo ngày" */
  title: string;
}

/** Vạch trục dọc luôn là số nguyên, không trùng: max ≤ 4 → mọi số 0..max; lớn hơn → bước 1, 2, 5, 10, 20, 50…
 *  nhỏ nhất sao cho có ≤ 4 khoảng (tức 3–5 vạch). Trả về đỉnh trục (bội của bước, ≥ giá trị lớn nhất). */
export function axisTicks(dataMax: number): { max: number; ticks: number[] } {
  const top = Math.max(1, Math.ceil(dataMax));
  let step = 1;
  if (top > 4) {
    for (let mag = 1; ; mag *= 10) {
      const found = [1, 2, 5].map((m) => m * mag).find((s) => Math.ceil(top / s) <= 4);
      if (found) {
        step = found;
        break;
      }
    }
  }
  const max = step * Math.ceil(top / step);
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  return { max, ticks };
}

/** Biểu đồ cột theo ngày, 1 hoặc 2 chuỗi (cột đứng cạnh nhau). Cùng kiểu ConversationStatsChart. */
export function OverviewDailyChart({ dates, series, title }: Props) {
  const totals = series.map((s) => s.values.reduce((a, b) => a + b, 0));
  if (dates.length === 0 || totals.every((t) => t === 0)) {
    return <p className="rounded-lg bg-gray-50 px-3 py-6 text-center text-sm text-gray-500">Chưa có dữ liệu trong khoảng này</p>;
  }

  const { max, ticks } = axisTicks(Math.max(1, ...series.flatMap((s) => s.values)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const step = plotW / Math.max(1, dates.length);
  const groupW = Math.max(2, step * 0.7);
  const barW = groupW / series.length;
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const labelEvery = dates.length <= 7 ? 1 : dates.length <= 30 ? 5 : 15;
  const aria = `${title}: ${dates.length} ngày từ ${dates[0]} đến ${dates[dates.length - 1]}; ` +
    series.map((s, i) => `tổng ${totals[i]} ${s.label}`).join(", ") + ".";

  return (
    <div className="max-w-5xl overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[480px]" role="img" aria-label={aria}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e5e7eb" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6b7280">{t}</text>
          </g>
        ))}
        {dates.map((date, i) => {
          const x0 = PAD.left + step * i + (step - groupW) / 2;
          const tip = `${date}: ` + series.map((s) => `${s.values[i] ?? 0} ${s.label}`).join(", ");
          return (
            <g key={date}>
              {series.map((s, k) => {
                const v = s.values[i] ?? 0;
                return v > 0 ? (
                  <rect key={s.label} x={x0 + k * barW} y={y(v)} width={Math.max(1, barW - 0.5)}
                        height={PAD.top + plotH - y(v)} fill={s.color} rx="2">
                    <title>{tip}</title>
                  </rect>
                ) : null;
              })}
              {i % labelEvery === 0 && (
                <text x={x0 + groupW / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#6b7280">{shortDate(date)}</text>
              )}
            </g>
          );
        })}
        <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + plotH} y2={PAD.top + plotH} stroke="#9ca3af" />
      </svg>
      <p className="mt-1 text-xs text-gray-500">
        {series.map((s, i) => (
          <span key={s.label} className={i > 0 ? "ml-3" : undefined}>
            <span className={`mr-1 inline-block h-2 w-3 rounded-sm align-middle ${s.legendClass}`} />
            {s.label}
          </span>
        ))}
      </p>
    </div>
  );
}
