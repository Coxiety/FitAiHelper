"use client";

import { formatNumber, fullDate, shortDate, type ProgressDay } from "@/lib/progress";
import { VIEW_W as W, chartFontUnits, chartPads, dateLabelEvery, useChartBox } from "./chartScale";

/** Chiều cao vùng vẽ (đơn vị viewBox), như trước; lề trên/dưới cộng thêm theo cỡ chữ. */
const PLOT_H = 156;

/** Đường cân nặng: chỉ có điểm ở ngày có đo; đường nối các lần đo liên tiếp. */
export function WeightChart({ series }: { series: ProgressDay[] }) {
  // Đo bề rộng thật để chữ trục / nhãn ngày luôn 12px (hook gọi trước mọi return sớm)
  const { ref: boxRef, size } = useChartBox();
  const points = series
    .map((d, i) => ({ i, date: d.date, kg: d.weight_kg }))
    .filter((p): p is { i: number; date: string; kg: number } => p.kg !== null);

  if (points.length === 0) {
    return <p className="text-sm text-gray-500">Chưa có lần đo cân nặng nào trong khoảng này.</p>;
  }

  const kgs = points.map((p) => p.kg);
  const lo = Math.floor(Math.min(...kgs) - 1);
  const hi = Math.ceil(Math.max(...kgs) + 1);
  const ticks = [lo, (lo + hi) / 2, hi];
  const fs = chartFontUnits(size?.w);
  const PAD = chartPads(fs, ticks.map((t) => formatNumber(t)));
  const plotH = PLOT_H;
  const H = PAD.top + plotH + PAD.bottom;
  const plotW = W - PAD.left - PAD.right;
  const step = plotW / series.length;
  const x = (i: number) => PAD.left + step * i + step / 2;
  const y = (kg: number) => PAD.top + plotH - ((kg - lo) / (hi - lo)) * plotH;
  const labelEvery = dateLabelEvery(series.length, plotW, fs);
  const latest = points[points.length - 1];
  const aria =
    `Biểu đồ đường cân nặng, ${points.length} lần đo từ ${fullDate(series[0].date)} đến ` +
    `${fullDate(series[series.length - 1].date)}. Lần đo gần nhất ${formatNumber(latest.kg)} kg ngày ${fullDate(latest.date)}.`;

  return (
    <div>
      <div className="overflow-x-auto">
        <div ref={boxRef} className="min-w-[480px]">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[480px]" role="img" aria-label={aria}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e5e7eb" />
              <text x={PAD.left - fs * 0.4} y={y(t) + fs * 0.35} textAnchor="end" fontSize={fs} fill="#6b7280">
                {formatNumber(t)}
              </text>
            </g>
          ))}
          {points.length > 1 && (
            <polyline
              points={points.map((p) => `${x(p.i)},${y(p.kg)}`).join(" ")}
              fill="none"
              stroke="#0ea5e9"
              strokeWidth="2"
            />
          )}
          {points.map((p) => (
            <circle key={p.date} cx={x(p.i)} cy={y(p.kg)} r={4} fill="#0284c7">
              <title>{`${fullDate(p.date)}: ${formatNumber(p.kg)} kg`}</title>
            </circle>
          ))}
          {series.map((d, i) =>
            i % labelEvery === 0 ? (
              <text key={d.date} x={x(i)} y={PAD.top + plotH + fs * 1.3} textAnchor="middle" fontSize={fs} fill="#6b7280">
                {shortDate(d.date)}
              </text>
            ) : null
          )}
          <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + plotH} y2={PAD.top + plotH} stroke="#9ca3af" />
        </svg>
        </div>
      </div>
      <p className="mt-2 text-sm text-gray-700">
        Lần đo gần nhất trong khoảng: {formatNumber(latest.kg)} kg ({fullDate(latest.date)}), {points.length} lần đo.
      </p>
    </div>
  );
}
