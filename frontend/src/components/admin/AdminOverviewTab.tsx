"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { OverviewDailyChart } from "@/components/admin/OverviewDailyChart";
import { cn } from "@/lib/utils";
import { formatNumber, fullDate } from "@/lib/progress";
import {
  MIN_GROUP,
  OTHER_BUCKET,
  STATS_DAYS,
  WORKOUT_CATEGORY_LABELS,
  adminStatsApi,
  type OverviewStats,
  type StatsDays,
  type TopItem,
} from "@/lib/adminStats";

interface Props {
  onUnauthorized: () => void;
  onForbidden: () => void;
}

const OTHER_BUCKET_LABEL = `Các mục còn lại (dưới ${MIN_GROUP} người)`;
const NO_DATA_TITLE = "Chưa đủ dữ liệu";

// Màu cột: brand-300 như ConversationStatsChart; amber-400 cho chuỗi thứ hai
const BRAND = { color: "#6ee7b7", legendClass: "bg-brand-300" };
const AMBER = { color: "#fbbf24", legendClass: "bg-amber-400" };

function Stat({ label, value, note }: { label: string; value: number | string | null; note?: ReactNode }) {
  const empty = value === null;
  return (
    <div className="rounded-lg bg-gray-50 p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-lg font-semibold text-gray-900" title={empty ? NO_DATA_TITLE : undefined}>
        {empty ? "–" : typeof value === "number" ? formatNumber(value) : value}
      </p>
      {note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}
    </div>
  );
}

function TopTable({ title, items, label }: { title: string; items: TopItem[]; label?: (name: string) => string }) {
  return (
    <div className="rounded-lg bg-gray-50 p-3">
      <h4 className="mb-2 text-sm font-medium text-gray-800">{title}</h4>
      {items.length === 0 ? (
        <p className="text-xs text-gray-500">Chưa đủ dữ liệu (cần từ {MIN_GROUP} người trở lên mỗi mục)</p>
      ) : (
        <table className="w-full text-sm">
          <tbody className="divide-y divide-gray-200">
            {items.map((it) => {
              const other = it.name === OTHER_BUCKET;
              return (
                <tr key={it.name}>
                  <td className={cn("py-1 pr-2", other ? "italic text-gray-500" : "text-gray-800")}>
                    {other ? OTHER_BUCKET_LABEL : label ? label(it.name) : it.name}
                  </td>
                  <td className="py-1 text-right font-medium text-gray-900">{formatNumber(it.count, 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
      <h3 className="mb-3 text-base font-semibold text-gray-900">{title}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

const categoryLabel = (name: string) => WORKOUT_CATEGORY_LABELS[name] ?? name;

/** Tab "Tổng quan": chỉ số tổng hợp (không danh tính) từ GET /admin/stats/overview. */
export function AdminOverviewTab({ onUnauthorized, onForbidden }: Props) {
  const [days, setDays] = useState<StatsDays>(30);
  const [data, setData] = useState<OverviewStats | null>(null);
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
    adminStatsApi
      .overview(days)
      .then((res) => mine === seq.current && setData(res))
      .catch((err) => {
        if (mine !== seq.current || fail(err)) return;
        setError("Không tải được thống kê tổng quan.");
      })
      .finally(() => mine === seq.current && setLoading(false));
  }, [days, fail]);

  const u = data?.users;
  const t = data?.training;
  const n = data?.nutrition;
  const s = data?.system;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Tổng quan</h2>
          {data && (
            <p className="text-xs text-gray-500">
              {fullDate(data.start)} – {fullDate(data.end)} (giờ Việt Nam){loading && " · đang cập nhật…"}
            </p>
          )}
        </div>
        <div className="flex gap-1" role="group" aria-label="Khoảng thời gian">
          {STATS_DAYS.map((d) => (
            <button key={d} onClick={() => setDays(d)} aria-pressed={d === days}
                    className={cn("rounded-md px-3 py-1 text-sm font-medium",
                                  d === days ? "bg-brand-700 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>
              {d} ngày
            </button>
          ))}
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!data && loading && <p className="text-sm text-gray-400">Đang tải thống kê…</p>}

      {data && u && t && n && s && (
        <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          <Group title="Người dùng">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Tổng" value={u.total}
                    note={`đã loại ${u.excluded_admin} admin, ${u.excluded_locked} tài khoản bị khoá`} />
              <Stat label={`Mới trong ${data.days} ngày`} value={u.new} />
              <Stat label="Hoạt động 7 ngày" value={u.active_7d} />
              <Stat label="Hoạt động 30 ngày" value={u.active_30d} />
            </div>
            <OverviewDailyChart title="Người dùng mới theo ngày" dates={u.series.map((p) => p.date)}
                                series={[{ label: "người dùng mới", ...BRAND, values: u.series.map((p) => p.new) }]} />
          </Group>

          <Group title="Tập luyện">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label="Số buổi" value={t.sessions} />
              <Stat label="Tổng phút" value={t.minutes_known}
                    note={`chỉ tính buổi có ghi phút; ${t.sessions_without_minutes} buổi không có số phút`} />
              <Stat label="TB phút / buổi" value={t.avg_min_per_session} />
              <Stat label="TB buổi / người / tuần" value={t.avg_sessions_per_user_week}
                    note={t.avg_sessions_per_user_week === null ? `cần từ ${MIN_GROUP} người có buổi tập` : undefined} />
              <Stat label="Số người có ít nhất 1 buổi" value={t.users_with_session} />
              <Stat label="Tỉ lệ hoàn thành lộ trình"
                    value={t.enrollments.completion_pct === null ? null : `${formatNumber(t.enrollments.completion_pct)}%`}
                    note={`đang theo: ${t.enrollments.active}; tính trên toàn thời gian`} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TopTable title="Loại hoạt động (buổi tự ghi)" items={t.by_category} label={categoryLabel} />
              <TopTable title="Chương trình (số ngày hoàn thành)" items={t.top_programs} />
            </div>
            <OverviewDailyChart
              title="Buổi tập và bữa ăn theo ngày"
              dates={t.series.map((p) => p.date)}
              series={[
                { label: "buổi tập", ...BRAND, values: t.series.map((p) => p.sessions) },
                { label: "bữa ăn đã ghi", ...AMBER, values: n.series.map((p) => p.meals) },
              ]}
            />
          </Group>

          <Group title="Dinh dưỡng">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Số bữa đã ghi" value={n.meals} />
              <Stat label="Số người ghi nhật ký" value={n.users_logging} />
            </div>
            <TopTable title="Thực phẩm hay ghi (danh mục thực phẩm)" items={n.top_foods} />
          </Group>

          <Group title="Hệ thống">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Số thực phẩm" value={s.foods} />
              <Stat label="Tài liệu (đã lập chỉ mục / tổng)"
                    value={`${formatNumber(s.documents_indexed, 0)} / ${formatNumber(s.documents_total, 0)}`} />
              <Stat label={`Phiên chat (${data.days} ngày)`} value={s.chat_sessions} />
              <Stat label={`Tin nhắn chat (${data.days} ngày)`} value={s.chat_messages} />
            </div>
          </Group>

          <p className="text-xs text-gray-500">
            Hoạt động = có ít nhất một thao tác ghi dữ liệu (tập, ăn, đo cơ thể, chat). Chỉ hiện số tổng hợp, không có
            thông tin cá nhân.
          </p>
        </div>
      )}
    </div>
  );
}
