"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, Dumbbell, Layers } from "lucide-react";

import { DailyWorkoutPlanner } from "@/components/training/DailyWorkoutPlanner";
import { GuidedRoutinesSection } from "@/components/training/GuidedRoutinesSection";
import { TrainingCalendarSection } from "@/components/training/TrainingCalendarSection";
import { WorkoutLogsSection } from "@/components/training/WorkoutLogsSection";
import { cn } from "@/lib/utils";

type TrainingSubTab = "daily" | "calendar" | "programs";

const TRAINING_TABS: { key: TrainingSubTab; label: string; Icon: typeof Dumbbell }[] = [
  { key: "daily", label: "Hôm nay", Icon: Dumbbell },
  { key: "calendar", label: "Lịch tập & Nhật ký", Icon: CalendarDays },
  { key: "programs", label: "Chương trình", Icon: Layers },
];

/** Bọc phần chương trình gốc của duytanjr vào 3 tab con gọn gàng cùng các tính năng tập luyện mới. */
export function TrainingHub({
  onUnauthorized,
  children,
}: {
  onUnauthorized: () => void;
  children: ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<TrainingSubTab>("daily");
  const [logRefreshKey, setLogRefreshKey] = useState(0);

  return (
    <div className="space-y-5">
      <nav
        aria-label="Chức năng tập luyện"
        role="tablist"
        className="flex flex-wrap gap-2 rounded-2xl border border-line bg-surface p-1.5 shadow-card"
      >
        {TRAINING_TABS.map(({ key, label, Icon }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all",
                active ? "bg-brand-700 text-white shadow-sm" : "text-muted hover:bg-gray-100 hover:text-ink"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {activeTab === "daily" ? (
        <div className="space-y-6">
          <DailyWorkoutPlanner
            onWorkoutLogged={() => setLogRefreshKey((k) => k + 1)}
            onUnauthorized={onUnauthorized}
          />
          <GuidedRoutinesSection
            onWorkoutLogged={() => setLogRefreshKey((k) => k + 1)}
            onUnauthorized={onUnauthorized}
          />
        </div>
      ) : null}

      {activeTab === "calendar" ? (
        <div className="space-y-6">
          <TrainingCalendarSection
            refreshKey={logRefreshKey}
            onWorkoutLogged={() => setLogRefreshKey((k) => k + 1)}
            onUnauthorized={onUnauthorized}
          />
          <WorkoutLogsSection onUnauthorized={onUnauthorized} refreshKey={logRefreshKey} />
        </div>
      ) : null}

      {activeTab === "programs" ? <div className="space-y-6">{children}</div> : null}
    </div>
  );
}
