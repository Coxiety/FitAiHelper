"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth-store";
import { AppHeader } from "@/components/layout/AppHeader";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { isValidTarget } from "@/components/ui/StatCard";
import { CalendarDays, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";
import { authApi } from "@/lib/auth";
import { mealsApi, todayVN, type DailySummary } from "@/lib/meals";
import {
  PROGRESS_DAYS,
  bodyMetricsApi,
  formatNumber,
  fullDate,
  progressApi,
  type BodyMetric,
  type Progress,
  type ProgressDays,
  type WeeklyReport,
} from "@/lib/progress";
import { BodyMetricsPanel } from "@/components/dashboard/BodyMetricsPanel";
import { CalorieChart } from "@/components/dashboard/CalorieChart";
import { ProfileInvite, TodayStats } from "@/components/dashboard/TodayCard";
import { WeeklyReportCard } from "@/components/dashboard/WeeklyReportCard";
import { TrainingWeekCard } from "@/components/dashboard/TrainingWeekCard";
import { WeightChart } from "@/components/dashboard/WeightChart";
import { MetricsCard } from "@/components/dashboard/MetricsCard";
import { HealthNotice } from "@/components/health/HealthNotice";
import { NUTRITION_DOMAINS } from "@/lib/medical";

/** Cộng/trừ số ngày cho chuỗi YYYY-MM-DD (tính theo UTC để không lệch múi giờ máy). */
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Thứ Hai của tuần chứa ngày `iso` (tuần bắt đầu từ thứ Hai). */
function mondayOf(iso: string): string {
  const weekday = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // thứ Hai = 0
  return addDays(iso, -weekday);
}

/** Thẻ có tiêu đề của dashboard, dựng từ Card dùng chung (đệm gọn p-4 sm:p-5 qua prop/class, KHÔNG đổi mặc định
 *  của Card). Thẻ luôn h-full và phần thân là flex cột co giãn: thẻ cao bằng thẻ cùng hàng, phần tử con nào cần nằm
 *  sát đáy thì dùng mt-auto; biểu đồ calo dùng phần thân này để giãn cao. */
function Panel({
  title,
  children,
  right,
  className,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card padding="sm" className={cn("flex h-full flex-col sm:p-5", className)}>
      <section className="flex flex-1 flex-col">
        <CardHeader className="mb-3 items-center">
          <CardTitle>{title}</CardTitle>
          {right}
        </CardHeader>
        <div className="flex flex-1 flex-col">{children}</div>
      </section>
    </Card>
  );
}

/** Thứ trong tuần của ngày YYYY-MM-DD (lấy từ ngày server trả về, không phụ thuộc múi giờ máy). */
function weekdayVN(iso: string): string {
  const names = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  return names[new Date(`${iso}T00:00:00Z`).getUTCDay()];
}

/** Thẻ chào đầu trang: tên, ngày hôm nay, một dòng tóm tắt calo hôm nay. */
function GreetingCard({
  name,
  today,
  children,
}: {
  name: string;
  today: DailySummary | null;
  /** Phần thân bên dưới lời chào (4 thẻ hôm nay); co giãn để lấp chiều cao còn lại của thẻ */
  children?: React.ReactNode;
}) {
  const hasLog = !!today && today.entries_count > 0;
  const target = today?.target?.energy_kcal;
  return (
    <section
      aria-labelledby="dashboard-title"
      className="flex h-full flex-col rounded-card border border-brand-100 bg-gradient-to-br from-brand-50 via-white to-teal-50 p-4 shadow-card sm:p-5"
    >
      <h1 id="dashboard-title" className="text-xs font-semibold uppercase tracking-wide text-brand-800">
        Tiến độ
      </h1>
      <p className="mt-1 text-2xl font-bold text-ink sm:text-3xl">Xin chào, {name}.</p>
      {today && (
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
          <CalendarDays aria-hidden className="h-4 w-4" />
          {weekdayVN(today.date)}, {fullDate(today.date)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {today &&
          (hasLog ? (
            <p className="text-sm text-ink">
              Hôm nay bạn đã ghi{" "}
              <strong className="font-semibold">
                {formatNumber(today.eaten.energy_kcal, 0)}
                {isValidTarget(target) && `/${formatNumber(target, 0)}`} kcal
              </strong>
              .
            </p>
          ) : (
            <p className="text-sm text-ink">Bạn chưa ghi bữa ăn nào hôm nay.</p>
          ))}
        <Link
          href="/meals"
          className="inline-flex items-center gap-1.5 rounded-control bg-brand-700 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-800 outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
        >
          <UtensilsCrossed aria-hidden className="h-4 w-4" />
          Ghi bữa ăn hôm nay
        </Link>
      </div>
      {children && <div className="mt-4 flex flex-1 flex-col">{children}</div>}
    </section>
  );
}

export function DashboardView() {
  const router = useRouter();
  const { user, isAuthenticated, hydrated } = useAuthStore();
  const [days, setDays] = useState<ProgressDays>(7);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [today, setToday] = useState<DailySummary | null>(null);
  const [metrics, setMetrics] = useState<BodyMetric[]>([]);
  // Tăng sau khi ghi/xoá cân nặng → MetricsCard tải lại BMI/BMR/TDEE (cân nặng hồ sơ có thể đã đổi)
  const [metricsReload, setMetricsReload] = useState(0);
  const [weekStart, setWeekStart] = useState(() => addDays(mondayOf(todayVN()), -7));
  const [weekly, setWeekly] = useState<WeeklyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [weeklyLoading, setWeeklyLoading] = useState(false);
  const [error, setError] = useState("");
  const [weeklyError, setWeeklyError] = useState("");
  const loadSeq = useRef(0);
  const weeklySeq = useRef(0);

  const handleUnauthorized = useCallback(() => router.replace("/login"), [router]);

  useEffect(() => {
    if (hydrated && !isAuthenticated) router.replace("/login");
  }, [hydrated, isAuthenticated, router]);

  // Làm mới thông tin user (role có thể đã đổi bằng make_admin) — chỉ để hiện/ẩn liên kết quản trị
  useEffect(() => {
    if (!isAuthenticated) return;
    authApi
      .me()
      .then((me) => {
        const { token, setAuth } = useAuthStore.getState();
        if (token) setAuth(me, token);
      })
      .catch(() => {});
  }, [isAuthenticated]);

  const load = useCallback(
    async (range: ProgressDays) => {
      const seq = ++loadSeq.current;
      setLoading(true);
      setError("");
      try {
        const [p, s, m] = await Promise.all([
          progressApi.get(range),
          mealsApi.summary(todayVN()),
          bodyMetricsApi.list(),
        ]);
        if (seq !== loadSeq.current) return;
        setProgress(p);
        setToday(s);
        setMetrics(m.items);
      } catch (err: any) {
        if (seq !== loadSeq.current) return;
        if (err?.status === 401) return handleUnauthorized();
        setError("Không tải được dữ liệu tiến độ. Vui lòng thử lại sau.");
      } finally {
        if (seq === loadSeq.current) setLoading(false);
      }
    },
    [handleUnauthorized]
  );

  const loadWeekly = useCallback(
    async (start: string) => {
      const seq = ++weeklySeq.current;
      setWeeklyLoading(true);
      setWeeklyError("");
      try {
        const r = await progressApi.weeklyReport(start);
        if (seq !== weeklySeq.current) return;
        setWeekly(r);
      } catch (err: any) {
        if (seq !== weeklySeq.current) return;
        if (err?.status === 401) return handleUnauthorized();
        setWeeklyError("Không tải được báo cáo tuần. Vui lòng thử lại sau.");
      } finally {
        if (seq === weeklySeq.current) setWeeklyLoading(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (isAuthenticated) load(days);
  }, [isAuthenticated, days, load]);

  useEffect(() => {
    if (isAuthenticated) loadWeekly(weekStart);
  }, [isAuthenticated, weekStart, loadWeekly]);

  const refreshAll = () => {
    load(days);
    loadWeekly(weekStart);
    setMetricsReload((k) => k + 1);
  };

  const stats = progress?.stats;
  const kcalComparison = stats?.comparison?.energy_kcal ?? null;
  const currentMonday = mondayOf(todayVN());

  return (
    <div className="min-h-screen bg-canvas">
      <AppHeader />

      <PageContainer className="space-y-4 py-6">
        {/* Trang tổng quan nói về ăn uống: chỉ cảnh báo dinh dưỡng và chung (cảnh báo tập ở trang Tập luyện) */}
        {progress && <HealthNotice warnings={progress.health_warnings} domains={NUTRITION_DOMAINS} />}

        {error && (
          <div className="flex items-center justify-between rounded-control bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error}</span>
            <Button size="sm" variant="secondary" onClick={() => load(days)}>
              Thử lại
            </Button>
          </div>
        )}

        {/* Hàng trên (lưới 12 cột từ màn lg): trái = MỘT thẻ (lời chào + 4 thẻ hôm nay); phải = calo theo ngày.
            items-stretch: hai ô lưới cao bằng nhau; hai thẻ đều h-full; 4 thẻ hôm nay co giãn (flex-1, hàng 1fr)
            để thẻ trái lấp hết chiều cao khi thẻ calo cao hơn. */}
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <GreetingCard name={user?.full_name ?? user?.email ?? "bạn"} today={today}>
              {loading && !progress ? (
                <p className="text-sm text-muted">Đang tải…</p>
              ) : (
                today && progress && <TodayStats summary={today} layout="fill" />
              )}
            </GreetingCard>
          </div>
          <div className="lg:col-span-6">
            {progress && stats && (
              <Panel
                title={`Calo theo ngày (${progress.period_label})`}
                right={
                  <div className="flex gap-1" role="group" aria-label="Chọn khoảng thời gian">
                    {PROGRESS_DAYS.map((d) => (
                      <button
                        key={d}
                        onClick={() => setDays(d)}
                        disabled={loading}
                        aria-pressed={d === days}
                        className={cn(
                          "rounded-control px-3 py-1 text-sm font-medium transition-colors disabled:opacity-60",
                          "outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1",
                          d === days ? "bg-brand-700 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        )}
                      >
                        {d} ngày
                      </button>
                    ))}
                  </div>
                }
              >
                <CalorieChart fill series={progress.series} target={progress.target?.energy_kcal ?? null} />
                <div className="mt-3 space-y-1 rounded-control border border-line bg-canvas p-3 text-sm text-ink">
                  <p>
                    Có nhật ký {stats.logged_days}/{stats.days_count} ngày
                    {stats.incomplete_days > 0 && `, ${stats.incomplete_days} ngày tổng chưa đầy đủ`}.
                  </p>
                  {stats.average.energy_kcal !== null && (
                    <p>
                      Calo trung bình: {formatNumber(stats.average.energy_kcal, 0)} kcal/ngày
                      {kcalComparison &&
                        (kcalComparison.diff === 0
                          ? ", bằng mục tiêu"
                          : `, ${kcalComparison.diff < 0 ? "thấp hơn" : "cao hơn"} mục tiêu ` +
                            `${formatNumber(Math.abs(kcalComparison.diff), 0)} kcal (${formatNumber(Math.abs(kcalComparison.diff_pct))}%)`)}
                      .
                    </p>
                  )}
                  {stats.average.energy_kcal !== null && <p className="text-muted">{stats.calorie_note}</p>}
                </div>
                {!progress.is_complete && (
                  <div className="mt-3">
                    <ProfileInvite missing={progress.missing_fields} />
                  </div>
                )}
              </Panel>
            )}
            {loading && !progress && (
              <Panel title="Calo theo ngày">
                <p className="text-sm text-muted">Đang tải…</p>
              </Panel>
            )}
          </div>
        </div>

        {/* Hàng giữa: chỉ số sức khỏe (BMI, BMR, TDEE, calo mục tiêu, thang BMI, phân bổ macro, căn cứ) */}
        <MetricsCard onUnauthorized={handleUnauthorized} reloadKey={metricsReload} />

        {/* Hàng dưới: Cân nặng | Ghi cân nặng; Báo cáo tuần | Tập luyện tuần này */}
        {/* items-stretch + thẻ h-full: hai thẻ cùng hàng cao bằng nhau; dòng trạng thái / liên kết của thẻ ít nội dung
            dồn đáy bằng mt-auto, nên phần giãn ra nằm giữa nội dung chính và dòng cuối, không lộ khoảng trống ở đáy */}
        <div className="grid items-stretch gap-4 lg:grid-cols-2">
          {progress && stats && (
            <Panel title={`Cân nặng (${progress.period_label})`}>
              <p className="mb-2 text-sm text-muted">
                Cân nặng gần nhất:{" "}
                {progress.latest_weight ? (
                  <strong className="text-ink">
                    {formatNumber(progress.latest_weight.weight_kg)} kg ({fullDate(progress.latest_weight.measured_on)})
                  </strong>
                ) : (
                  "chưa có lần đo"
                )}
              </p>
              <WeightChart series={progress.series} />
              <p className="mt-auto pt-2 text-sm text-ink">
                {stats.weight_change
                  ? `Thay đổi ${stats.weight_change.change_kg > 0 ? "+" : stats.weight_change.change_kg < 0 ? "−" : ""}` +
                    `${formatNumber(Math.abs(stats.weight_change.change_kg))} kg: từ ${formatNumber(stats.weight_change.first_kg)} kg ` +
                    `(${fullDate(stats.weight_change.first_date)}) đến ${formatNumber(stats.weight_change.last_kg)} kg ` +
                    `(${fullDate(stats.weight_change.last_date)}), ${stats.weight_change.measurements_count} lần đo.`
                  : "Chưa đủ 2 lần đo trong khoảng này để tính thay đổi."}
              </p>
            </Panel>
          )}

          {progress && stats && (
            <Panel title="Ghi cân nặng">
              <BodyMetricsPanel items={metrics} onChanged={refreshAll} onUnauthorized={handleUnauthorized} />
            </Panel>
          )}

          {weeklyError && (
            <div className="flex items-center justify-between rounded-control bg-red-50 px-4 py-3 text-sm text-red-700 lg:col-span-2">
              <span>{weeklyError}</span>
              <Button size="sm" variant="secondary" onClick={() => loadWeekly(weekStart)}>
                Thử lại
              </Button>
            </div>
          )}
          {weekly && (
            <WeeklyReportCard
              report={weekly}
              busy={weeklyLoading}
              canGoNext={weekStart < currentMonday}
              onPrev={() => setWeekStart(addDays(weekStart, -7))}
              onNext={() => setWeekStart(addDays(weekStart, 7))}
            />
          )}

          <TrainingWeekCard onUnauthorized={handleUnauthorized} />

          <div className="rounded-card bg-gradient-to-r from-brand-700 to-teal-700 p-4 text-white shadow-raised sm:p-5 lg:col-span-2">
            <h2 className="text-lg font-bold">Hỏi AI về tiến độ</h2>
            <p className="mt-1 text-sm text-brand-50">Ví dụ: &quot;7 ngày gần nhất tôi ăn trung bình bao nhiêu calo?&quot;</p>
            <Link href="/chat" className="mt-3 inline-block">
              <Button variant="secondary">Bắt đầu chat →</Button>
            </Link>
          </div>
        </div>
      </PageContainer>
    </div>
  );
}
