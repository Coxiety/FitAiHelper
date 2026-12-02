import { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Độ rộng và lề ngang DUY NHẤT của ứng dụng: thanh điều hướng và nội dung mọi trang dùng chung để
 *  logo và tiêu đề trang thẳng hàng. Tối đa 1440px, lề 16 / 24 / 32px (mặc định / sm / lg).
 *  Nội dung cần hẹp hơn (form, trang đọc dài) thì giới hạn cục bộ bên trong, không đổi class này. */
export const CONTAINER_CLASS = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8";

export function Container({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn(CONTAINER_CLASS, className)} {...props} />;
}
