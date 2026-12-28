import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  DASHBOARD_PERIOD_LABEL,
  type BaseDashboardPeriod,
  type DashboardPeriod,
} from "@/lib/data/dashboard-insights";
import { DayPicker } from "@/components/day-picker";
import { isDayPeriod } from "@/lib/day-period";
import { shopTodayIso } from "@/lib/shop-time";

const PERIODS: BaseDashboardPeriod[] = ["today", "7d", "30d", "month"];

/** Seletor de período — navegação por Link (sem JS), mesma técnica já usada no filtro de /admin/appointments. */
export function PeriodSelector({ current }: { current: DashboardPeriod }) {
  return (
    <div className="scroll-row flex max-w-[calc(100vw-4.5rem)] items-center gap-2 max-md:!mx-0 max-md:!px-0 md:flex-wrap">
      <div className="inline-flex items-center gap-1 rounded-full border bg-[var(--surface-subtle)] p-1">
        {PERIODS.map((p) => (
          <Link
            key={p}
            href={`/admin/dashboard?period=${p}`}
            className={cn(
              "whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-medium transition-all sm:px-3.5 sm:text-sm",
              current === p
                ? "seg-active"
                : "text-foreground-muted hover:text-foreground",
            )}
          >
            {DASHBOARD_PERIOD_LABEL[p]}
          </Link>
        ))}
      </div>
      <DayPicker
        basePath="/admin/dashboard"
        activeIso={isDayPeriod(current) ? current.slice(4) : null}
        maxIso={shopTodayIso()}
      />
    </div>
  );
}
