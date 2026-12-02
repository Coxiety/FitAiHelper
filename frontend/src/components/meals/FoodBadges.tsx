import { cn } from "@/lib/utils";
import { PREPARATION_LABELS, type Preparation } from "@/lib/meals";

/** Nhãn trạng thái sống / chín / chế biến của một mục thực phẩm (dùng chung cho tìm và duyệt). */
export function PreparationBadge({ value }: { value: Preparation }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[11px] ring-1 ring-inset",
        value === "unknown" ? "bg-gray-50 text-gray-500 ring-gray-200" : "bg-sky-50 text-sky-700 ring-sky-200"
      )}
    >
      {PREPARATION_LABELS[value]}
    </span>
  );
}

/** Nhãn nguồn số liệu ngắn: "VN 2007" / "USDA" / "Quản trị viên nhập". */
export function SourceBadge({ label }: { label: string }) {
  return (
    <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] text-teal-800 ring-1 ring-inset ring-teal-200">
      {label}
    </span>
  );
}
