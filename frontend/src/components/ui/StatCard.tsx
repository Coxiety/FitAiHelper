import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Card } from "./Card";

export interface StatCardProgress {
  /** Giá trị hiện tại (vd. đã ăn). */
  value: number;
  /** Mục tiêu; chỉ vẽ thanh khi là số hợp lệ > 0 (không chia cho 0). */
  max: number | null | undefined;
  /** Nhãn cho trình đọc màn hình. */
  label: string;
}

export interface StatCardProps {
  label: string;
  value: ReactNode;
  unit?: string;
  /** Dòng phụ dưới số liệu (so sánh, mục tiêu…). */
  hint?: ReactNode;
  /** Biểu tượng (vd. một icon lucide-react), hiển thị trong ô màu nhấn. */
  icon?: ReactNode;
  /** "accent": số lớn màu cam đậm (accent-700, ≥ 4,5:1); "default": số màu ink. */
  emphasis?: "default" | "accent";
  /** Thanh tiến độ so với mục tiêu. */
  progress?: StatCardProgress;
  /** "over": vượt mục tiêu — thanh màu cảnh báo; nội dung chữ cảnh báo đặt trong `hint`. */
  status?: "normal" | "over";
  /** "md" (mặc định): như cũ. "compact": đệm p-3, nhãn 12px, số text-xl, ô biểu tượng 36px (trang Tổng quan). */
  size?: "md" | "compact";
  className?: string;
}

const SIZES = {
  md: { card: "", icon: "h-10 w-10", label: "text-sm", value: "mt-1 text-2xl", bar: "mt-2", hint: "mt-1.5" },
  compact: { card: "p-3", icon: "h-9 w-9", label: "text-xs", value: "mt-0.5 text-xl", bar: "mt-1.5", hint: "mt-1" },
} as const;

/** Mục tiêu dùng được để so sánh: số hữu hạn > 0. */
export function isValidTarget(max: number | null | undefined): max is number {
  return typeof max === "number" && Number.isFinite(max) && max > 0;
}

export function StatCard({
  label,
  value,
  unit,
  hint,
  icon,
  emphasis = "default",
  progress,
  status = "normal",
  size = "md",
  className,
}: StatCardProps) {
  const z = SIZES[size];
  const showBar = progress !== undefined && isValidTarget(progress.max);
  const pct = showBar ? Math.min(100, Math.max(0, (progress.value / (progress.max as number)) * 100)) : 0;

  return (
    <Card padding="sm" className={cn("flex items-start gap-3", z.card, className)}>
      {icon && (
        <span
          aria-hidden
          className={cn("flex shrink-0 items-center justify-center rounded-control bg-accent-100 text-accent-800", z.icon)}
        >
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium text-muted", z.label)}>{label}</p>
        <p
          className={cn(
            "font-bold tabular-nums",
            z.value,
            emphasis === "accent" ? "text-accent-700" : "text-ink"
          )}
        >
          {value}
          {unit && <span className="ml-1 text-sm font-medium text-muted">{unit}</span>}
        </p>
        {showBar && (
          <div
            className={cn("h-2 rounded-full bg-gray-100", z.bar)}
            role="progressbar"
            aria-label={progress.label}
            aria-valuenow={Math.round(pct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={cn("h-2 rounded-full", status === "over" ? "bg-accent-500" : "bg-brand-600")}
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
        {hint && <div className={cn("text-xs text-muted", z.hint)}>{hint}</div>}
      </div>
    </Card>
  );
}
