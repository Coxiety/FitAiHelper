"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { formatNumber, fullDate } from "@/lib/progress";
import {
  USER_SORTS,
  USER_SORT_LABELS,
  adminUsersApi,
  type AdminUsersOverview,
  type UserSort,
  type UserStatus,
} from "@/lib/adminUsers";

interface Props {
  onUnauthorized: () => void;
  onForbidden: () => void;
}

const STATUS: Record<UserStatus, { label: string; className: string }> = {
  active: { label: "Hoạt động", className: "bg-brand-50 text-brand-800 ring-brand-200" },
  inactive: { label: "Không hoạt động", className: "bg-gray-50 text-gray-600 ring-gray-200" },
  new: { label: "Mới", className: "bg-sky-50 text-sky-800 ring-sky-200" },
  locked: { label: "Khoá", className: "bg-red-50 text-red-700 ring-red-200" },
};

const NO_DATA_TITLE = "Chưa đủ dữ liệu";
const dash = <span title={NO_DATA_TITLE}>–</span>;

/** Tab "Người dùng": CHỈ XEM — danh sách số đếm hoạt động, không thao tác ghi. */
export function AdminUsersTab({ onUnauthorized, onForbidden }: Props) {
  const [sort, setSort] = useState<UserSort>("last_active");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminUsersOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const seq = useRef(0);

  const fail = useCallback((err: any): boolean => {
    if (err?.status === 401) {
      onUnauthorized();
      return true;
    }
    if (err?.status === 403 && err?.message === "Chỉ quản trị viên mới được truy cập.") {
      onForbidden();
      return true;
    }
    return false;
  }, [onUnauthorized, onForbidden]);

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    setError("");
    adminUsersApi
      .overview(sort, page)
      .then((res) => mine === seq.current && setData(res))
      .catch((err) => {
        if (mine !== seq.current || fail(err)) return;
        setError("Không tải được danh sách người dùng.");
      })
      .finally(() => mine === seq.current && setLoading(false));
  }, [sort, page, fail]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="space-y-4">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900">Người dùng (chỉ xem)</h2>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Sắp xếp theo">
            {USER_SORTS.map((s) => (
              <button key={s} onClick={() => { setSort(s); setPage(1); }} aria-pressed={s === sort}
                      className={cn("rounded-md px-3 py-1 text-sm font-medium",
                                    s === sort ? "bg-brand-700 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>
                {USER_SORT_LABELS[s]}
              </button>
            ))}
          </div>
        </div>

        {data && (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ["Tổng người dùng", formatNumber(data.users_total, 0)],
              ["Có hoạt động", formatNumber(data.with_activity, 0)],
              ["Gắn bó TB (ngày)", data.avg_tenure_days === null ? null : formatNumber(data.avg_tenure_days)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-gray-500">{label}</p>
                <p className="text-lg font-semibold text-gray-900">{value === null ? dash : value}</p>
              </div>
            ))}
          </div>
        )}

        {!data && loading && <p className="text-sm text-gray-400">Đang tải danh sách…</p>}
        {data && data.total === 0 && <p className="py-6 text-center text-sm text-gray-500">Chưa có người dùng</p>}

        {data && data.total > 0 && (
          <div className={cn("overflow-x-auto transition-opacity", loading && "opacity-60")} aria-busy={loading}>
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Đăng ký</th>
                  <th className="py-2 pr-3 font-medium">Hoạt động gần nhất</th>
                  <th className="py-2 pr-3 text-right font-medium">Gắn bó (ngày)</th>
                  <th className="py-2 pr-3 text-right font-medium">Buổi tập</th>
                  <th className="py-2 pr-3 text-right font-medium">Phút tập</th>
                  <th className="py-2 pr-3 text-right font-medium">Bữa ăn</th>
                  <th className="py-2 pr-3 text-right font-medium">Tin chat</th>
                  <th className="py-2 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.items.map((u) => (
                  <tr key={u.email}>
                    <td className="max-w-[260px] truncate py-2 pr-3 text-gray-900" title={u.email}>{u.email}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-700">{fullDate(u.created_on)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-700">
                      {u.last_active_on === null ? dash : (
                        <>
                          {fullDate(u.last_active_on)}
                          {u.days_since_active !== null && (
                            <span className="ml-1 text-xs text-gray-400">
                              ({u.days_since_active === 0 ? "hôm nay" : `${u.days_since_active} ngày trước`})
                            </span>
                          )}
                        </>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right">{u.tenure_days === null ? dash : formatNumber(u.tenure_days, 0)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(u.workout_sessions, 0)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(u.minutes_known, 0)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(u.meals_logged, 0)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(u.chat_messages, 0)}</td>
                    <td className="py-2">
                      <span className={cn("inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs ring-1",
                                          STATUS[u.status].className)}>
                        {STATUS[u.status].label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="mt-3 flex items-center justify-between gap-2 text-sm">
            <Button size="sm" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
              Trước
            </Button>
            <span className="text-gray-600">Trang {Math.min(page, pages)}/{pages}</span>
            <Button size="sm" variant="secondary" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>
              Sau
            </Button>
          </div>
        )}
      </section>

      <p className="text-xs text-gray-500">
        Chỉ hiện số đếm hoạt động, không có dữ liệu sức khoẻ hay nội dung chat. Gắn bó = số ngày từ lúc đăng ký đến hoạt
        động gần nhất. Phút tập chỉ tính buổi có ghi phút.
      </p>
    </div>
  );
}
