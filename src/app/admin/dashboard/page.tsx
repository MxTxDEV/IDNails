import { requireAdminContext } from "@/lib/require-admin";
import { getDashboardAlerts } from "@/lib/data/dashboard";
import { countStockAlerts } from "@/lib/data/stock";
import { parseDayPeriod, toDayPeriod } from "@/lib/day-period";
import {
  getProfessionalPerformance,
  getCustomerInsights,
  getDashboardOverview,
  getNextAppointment,
  getOccupancyToday,
  getRecentActivity,
  getRevenueTimeSeries,
  getServiceBreakdown,
  getTodayAgenda,
  type DashboardPeriod,
} from "@/lib/data/dashboard-insights";
import { AutoRefresh } from "@/components/auto-refresh";
import { Reveal } from "./components/reveal";
import { Hero } from "./components/hero";
import { RevenueSection } from "./components/revenue-section";
import { TodayAgenda } from "./components/today-agenda";
import { NextAppointment } from "./components/next-appointment";
import { TeamSection } from "./components/team-section";
import { CustomersSection } from "./components/customers-section";
import { AttentionSection } from "./components/attention-section";
import { ActivitySection } from "./components/activity-section";
import { SummarySection } from "./components/summary-section";

const VALID_PERIODS: DashboardPeriod[] = ["today", "7d", "30d", "month"];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const user = await requireAdminContext();
  const sp = await searchParams;
  const dayIso = parseDayPeriod(sp.period);
  const period: DashboardPeriod = dayIso
    ? toDayPeriod(dayIso)
    : VALID_PERIODS.includes(sp.period as DashboardPeriod)
      ? (sp.period as DashboardPeriod)
      : "today";
  // Login de profissional vê só as próprias métricas — nunca faturamento/desempenho de outro profissional.
  const professionalId = user.role === "PROFESSIONAL" ? (user.professionalId ?? undefined) : undefined;

  const [overview, series, services, agenda, next, occupancy, performance, customers, alertsRaw, activity, stockAlerts] = await Promise.all([
    getDashboardOverview(user.companyId, period, professionalId),
    getRevenueTimeSeries(user.companyId, period, professionalId),
    getServiceBreakdown(user.companyId, period, professionalId),
    getTodayAgenda(user.companyId, professionalId),
    getNextAppointment(user.companyId, professionalId),
    getOccupancyToday(user.companyId, professionalId),
    professionalId ? Promise.resolve([]) : getProfessionalPerformance(user.companyId, period),
    getCustomerInsights(user.companyId, period, professionalId),
    getDashboardAlerts(user.companyId, professionalId),
    getRecentActivity(user.companyId, 8, professionalId),
    // Estoque é gestão do admin — login de profissional não vê esse alerta.
    professionalId ? Promise.resolve({ out: 0, low: 0 }) : countStockAlerts(user.companyId),
  ]);

  const alerts = [
    alertsRaw.pendingConfirmation > 0 && {
      text: `${alertsRaw.pendingConfirmation} agendamento(s) aguardando confirmação`,
      href: "/admin/appointments?status=PENDING",
    },
    overview.cancelledCount > 0 && { text: `${overview.cancelledCount} cancelamento(s) no período`, href: "/admin/appointments" },
    overview.noShowCount > 0 && { text: `${overview.noShowCount} falta(s) no período`, href: "/admin/appointments" },
    alertsRaw.overdueExpenses > 0 && { text: `${alertsRaw.overdueExpenses} despesa(s) vencida(s)`, href: "/admin/financial/expenses" },
    alertsRaw.goalsAtRiskCount > 0 && { text: `${alertsRaw.goalsAtRiskCount} meta(s) em risco`, href: "/admin/goals" },
    stockAlerts.out > 0 && { text: `${stockAlerts.out} produto(s) sem estoque`, href: "/admin/stock?filtro=zerado" },
    stockAlerts.low > 0 && { text: `${stockAlerts.low} produto(s) com estoque baixo`, href: "/admin/stock?filtro=baixo" },
    alertsRaw.unpaidCompleted > 0 && {
      text: `${alertsRaw.unpaidCompleted} atendimento(s) concluído(s) sem pagamento registrado`,
      href: "/admin/appointments?range=month",
    },
  ].filter((a): a is { text: string; href: string } => !!a);

  return (
    <div className="space-y-8 pb-4">
      <AutoRefresh />

      <Reveal>
        <Hero userName={user.name} period={period} overview={overview} occupancyPercent={occupancy.overallPercent} />
      </Reveal>

      <Reveal delayMs={60}>
        <RevenueSection revenue={overview.revenue} series={series} services={services} />
      </Reveal>

      <Reveal delayMs={60}>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            <TodayAgenda appointments={agenda} />
          </div>
          <NextAppointment appointment={next} />
        </div>
      </Reveal>

      {!professionalId && (
        <Reveal delayMs={60}>
          <TeamSection overallPercent={occupancy.overallPercent} occupancy={occupancy.perProfessional} performance={performance} />
        </Reveal>
      )}

      <Reveal delayMs={60}>
        <CustomersSection insights={customers} ticketMedio={overview.ticketMedio} />
      </Reveal>

      {alerts.length > 0 && (
        <Reveal delayMs={60}>
          <AttentionSection alerts={alerts} />
        </Reveal>
      )}

      <Reveal delayMs={60}>
        <ActivitySection items={activity} />
      </Reveal>

      <Reveal delayMs={60}>
        <SummarySection
          period={period}
          revenue={overview.revenue}
          appointmentsCount={overview.appointmentsCount}
          totalCustomers={customers.totalCustomers}
          ticketMedio={overview.ticketMedio}
          occupancyPercent={occupancy.overallPercent}
          newCustomers={customers.newCustomers}
        />
      </Reveal>
    </div>
  );
}
