"use client";

/**
 * Phần chung của CalorieChart và WeightChart: hai biểu đồ là SVG vẽ trong hệ toạ độ rộng VIEW_W đơn vị và co giãn
 * theo bề rộng khung. Cỡ chữ đặt trong hệ toạ độ đó nên phải tính theo bề rộng THẬT của khung để chữ trục / nhãn hiển
 * thị đúng LABEL_PX px ở mọi bề rộng (≥ MIN_CHART_PX), rồi lề và số nhãn ngày tính theo cỡ chữ đó.
 */
import { useLayoutEffect, useState } from "react";

/** Bề rộng hệ toạ độ vẽ (đơn vị viewBox). */
export const VIEW_W = 720;
/** Bề rộng tối thiểu của biểu đồ (px); hẹp hơn thì khung cuộn ngang. Khớp class min-w-[480px]. */
export const MIN_CHART_PX = 480;
/** Cỡ chữ thật (px) của nhãn trục, nhãn ngày và nhãn trong hình. */
export const LABEL_PX = 12;
/** Độ rộng trung bình một chữ số / ký tự nhãn so với cỡ chữ (ước lượng có dư cho Be Vietnam Pro). */
const CHAR_EM = 0.62;

/** Kích thước thật (px) của khung biểu đồ, cập nhật khi đổi cỡ (ResizeObserver). `ref` là ref dạng callback nên
 *  khung xuất hiện muộn (vd. biểu đồ cân nặng lúc đầu chưa có lần đo) vẫn được đo. */
export function useChartBox() {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((prev) => (prev && prev.w === width && prev.h === height ? prev : { w: width, h: height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return { ref, size };
}

/** Cỡ chữ trong đơn vị viewBox để hiển thị LABEL_PX px khi biểu đồ rộng `widthPx` (chưa đo được → coi là 480px,
 *  tức chữ lớn nhất, không bao giờ nhỏ hơn 12px). */
export function chartFontUnits(widthPx: number | undefined): number {
  const w = widthPx && widthPx > 0 ? Math.max(widthPx, MIN_CHART_PX) : MIN_CHART_PX;
  return (LABEL_PX * VIEW_W) / w;
}

/** Ước lượng độ rộng (đơn vị viewBox) của một nhãn `chars` ký tự ở cỡ `fs`. */
export function textUnits(chars: number, fs: number, bold = false): number {
  return chars * fs * (bold ? CHAR_EM + 0.04 : CHAR_EM);
}

/** Lề vùng vẽ theo cỡ chữ: trái đủ chỗ cho nhãn trục Y dài nhất, dưới đủ một dòng nhãn ngày, phải đủ nửa nhãn ngày
 *  cuối, trên đủ nửa chiều cao nhãn trục ở vạch cao nhất. */
export function chartPads(fs: number, yLabels: string[]) {
  const longest = Math.max(...yLabels.map((l) => l.length), 1);
  return {
    left: Math.ceil(textUnits(longest, fs) + fs * 0.6),
    right: Math.ceil(fs * 1.4),
    top: Math.ceil(fs * 0.7),
    bottom: Math.ceil(fs * 1.9),
  };
}

const LABEL_STEPS = [1, 2, 3, 5, 7, 10, 14, 15, 30, 45];

/** Cách quãng nhãn ngày: bước nhỏ nhất (trong dãy số tròn) để hai nhãn "dd/mm" liền nhau cách nhau ít nhất 0,8 cỡ
 *  chữ, tức không chồng nhau. */
export function dateLabelEvery(count: number, plotW: number, fs: number): number {
  const step = plotW / Math.max(count, 1);
  const need = textUnits(5, fs) + fs * 0.8;
  return LABEL_STEPS.find((n) => step * n >= need) ?? Math.ceil(need / step);
}
