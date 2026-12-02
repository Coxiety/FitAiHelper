"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Beef, Droplet, Flame, TriangleAlert, Wheat } from "lucide-react";
import type { DailySummary, MacroValues } from "@/lib/meals";
import { formatNumber } from "@/lib/progress";
import { cn } from "@/lib/utils";
import { StatCard, isValidTarget } from "@/components/ui/StatCard";

const MACROS: { key: keyof MacroValues; label: string; unit: string; icon: ReactNode }[] = [
  { key: "energy_kcal", label: "Calo", unit: "kcal", icon: <Flame className="h-5 w-5" /> },
  { key: "protein_g", label: "Protein", unit: "g", icon: <Beef className="h-5 w-5" /> },
  { key: "fat_g", label: "Chất béo", unit: "g", icon: <Droplet className="h-5 w-5" /> },
  { key: "carb_g", label: "Carb (không gồm xơ)", unit: "g", icon: <Wheat className="h-5 w-5" /> },
];

export function ProfileInvite({ missing }: { missing: string[] }) {
  return (
    <div className="rounded-control bg-brand-50 px-4 py-3 text-sm text-brand-800">
      Hồ sơ chưa đủ thông tin ({missing.join(", ")}) nên chưa so được với mục tiêu.{" "}
      <Link href="/onboarding" className="font-medium underline">
        Hoàn tất hồ sơ
      </Link>
    </div>
  );
}

/**
 * Lưới bốn thẻ: "wide" = 1/2/4 cột theo bề rộng trang; "fill" = tối đa 2 cột (2×2) và co giãn lấp chiều cao còn lại
 * của khối cha dạng flex cột (flex-1, mọi hàng 1fr: các thẻ cao bằng nhau, không chừa khoảng trắng dưới đáy).
 */
const LAYOUTS = {
  wide: { section: "space-y-3", grid: "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" },
  fill: { section: "flex flex-1 flex-col gap-3", grid: "grid flex-1 auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2" },
} as const;

/** Bốn thẻ hôm nay: calo và macro đã ăn so với mục tiêu. Số liệu lấy nguyên từ summary của server. */
export function TodayStats({ summary, layout = "wide" }: { summary: DailySummary; layout?: keyof typeof LAYOUTS }) {
  const hasLog = summary.entries_count > 0;
  const compact = layout === "fill"; // trong thẻ gộp lời chào: ô gọn hơn
  return (
    <section aria-label="Hôm nay" className={LAYOUTS[layout].section}>
      <div className={LAYOUTS[layout].grid}>
        {MACROS.map(({ key, label, unit, icon }) => {
          const digits = unit === "kcal" ? 0 : 1;
          const eaten = summary.eaten[key];
          const rawTarget = summary.target?.[key];
          const target = isValidTarget(rawTarget) ? rawTarget : null;
          // "Vượt mục tiêu" chỉ khi có nhật ký và mục tiêu là số hợp lệ > 0.
          const over = hasLog && target !== null && eaten > target;

          const value = hasLog ? (
            <>
              {formatNumber(eaten, digits)}
              {target !== null && (
                <span className={cn("font-medium text-muted", compact ? "text-sm" : "text-base")}> / {formatNumber(target, digits)}</span>
              )}
            </>
          ) : (
            <span className={cn("font-semibold text-muted", compact ? "text-base" : "text-lg")}>Chưa ghi</span>
          );

          let hint: ReactNode = null;
          if (over) {
            hint = (
              <span className="inline-flex items-center gap-1 font-medium text-accent-800">
                <TriangleAlert aria-hidden className="h-3.5 w-3.5" />
                Vượt mục tiêu {formatNumber(eaten - target, digits)} {unit}
              </span>
            );
          } else if (!hasLog && target !== null) {
            hint = `Mục tiêu ${formatNumber(target, digits)} ${unit}`;
          }

          return (
            <StatCard
              key={key}
              label={label}
              icon={icon}
              value={value}
              unit={hasLog ? unit : undefined}
              hint={hint}
              status={over ? "over" : "normal"}
              size={compact ? "compact" : "md"}
              progress={
                target !== null ? { value: hasLog ? eaten : 0, max: target, label: `${label} đã ăn so với mục tiêu` } : undefined
              }
            />
          );
        })}
      </div>
      {summary.incomplete_totals && (
        <p className="text-sm text-accent-800">
          ! Tổng chưa đầy đủ: {summary.incomplete_entries} mục thiếu số liệu, chỉ cộng các mục có số liệu.
        </p>
      )}
      {!summary.is_complete && <ProfileInvite missing={summary.missing_fields} />}
    </section>
  );
}
