import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/serialize";
import { appointmentClientName } from "@/lib/appointment-client";
import { dayRange, formatDayIso, isDayPeriod, type DayPeriod } from "@/lib/day-period";

/**
 * Camada de dados exclusiva do novo Dashboard. Isolada de
 * `data/dashboard.ts` (compartilhado com /admin/reports) e de
 * `data/financial.ts` — nenhuma query aqui é reutilizada por outro
 * módulo, e nenhuma regra de negócio é recalculada (preço, comissão,
 * disponibilidade de agenda): são apenas leituras/agregações sobre as
 * mesmas tabelas. Toda consulta é filtrada por companyId, vindo sempre
 * da sessão autenticada (nunca de input do cliente).
 */

export type BaseDashboardPeriod = "today" | "7d" | "30d" | "month";
/** Os quatro atalhos, ou um dia escolhido no calendário ("day:2026-12-01"). */
export type DashboardPeriod = BaseDashboardPeriod | DayPeriod;

export const DASHBOARD_PERIOD_LABEL: Record<BaseDashboardPeriod, string> = {
  today: "Hoje",
  "7d": "7 dias",
  "30d": "30 dias",
  month: "Este mês",
};

export function dashboardPeriodLabel(period: DashboardPeriod): string {
  return isDayPeriod(period) ? `Dia ${formatDayIso(period.slice(4))}` : DASHBOARD_PERIOD_LABEL[period];
}

function dateOnlyUTC(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Intervalo do período selecionado + o intervalo anterior de mesmo tamanho, para comparação. */
export function resolveDashboardRange(period: DashboardPeriod) {
  const today = dateOnlyUTC(shopNow());
  const to = new Date(today);
  to.setUTCDate(to.getUTCDate() + 1);

  if (isDayPeriod(period)) return dayRange(period.slice(4));

  if (period === "today") {
    const from = today;
    const prevFrom = new Date(today);
    prevFrom.setUTCDate(prevFrom.getUTCDate() - 1);
    return { from, to, prevFrom, prevTo: today };
  }

  if (period === "7d") {
    const from = new Date(today);
    from.setUTCDate(from.getUTCDate() - 6);
    const prevFrom = new Date(from);
    prevFrom.setUTCDate(prevFrom.getUTCDate() - 7);
    return { from, to, prevFrom, prevTo: from };
  }

  if (period === "30d") {
    const from = new Date(today);
    from.setUTCDate(from.getUTCDate() - 29);
    const prevFrom = new Date(from);
    prevFrom.setUTCDate(prevFrom.getUTCDate() - 30);
    return { from, to, prevFrom, prevTo: from };
  }

  // month
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const daysElapsed = today.getUTCDate();
  const prevFrom = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
  const prevTo = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, daysElapsed + 1));
  return { from, to, prevFrom, prevTo };
}

function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

async function revenueForRange(companyId: string, from: Date, to: Date, professionalId?: string) {
  const agg = await prisma.financialTransaction.aggregate({
    where: {
      companyId,
      type: "INCOME",
      transactionDate: { gte: from, lt: to },
      ...(professionalId ? { appointment: { professionalId } } : {}),
    },
    _sum: { amount: true },
  });
  return toNumber(agg._sum.amount);
}

export type DashboardOverview = {
  revenue: number;
  revenueChangePercent: number | null;
  appointmentsCount: number;
  completedCount: number;
  pendingCount: number;
  confirmedCount: number;
  cancelledCount: number;
  noShowCount: number;
  ticketMedio: number;
};

export async function getDashboardOverview(
  companyId: string,
  period: DashboardPeriod,
  professionalId?: string
): Promise<DashboardOverview> {
  const { from, to, prevFrom, prevTo } = resolveDashboardRange(period);
  const professionalFilter = professionalId ? { professionalId } : {};

  const [
    revenue,
    prevRevenue,
    appointmentsCount,
    completedCount,
    pendingCount,
    confirmedCount,
    cancelledCount,
    noShowCount,
  ] = await Promise.all([
    revenueForRange(companyId, from, to, professionalId),
    revenueForRange(companyId, prevFrom, prevTo, professionalId),
    prisma.appointment.count({ where: { companyId, appointmentDate: { gte: from, lt: to }, ...professionalFilter } }),
    prisma.appointment.count({ where: { companyId, appointmentDate: { gte: from, lt: to }, status: "COMPLETED", ...professionalFilter } }),
    prisma.appointment.count({ where: { companyId, appointmentDate: { gte: from, lt: to }, status: "PENDING", ...professionalFilter } }),
    prisma.appointment.count({ where: { companyId, appointmentDate: { gte: from, lt: to }, status: "CONFIRMED", ...professionalFilter } }),
    prisma.appointment.count({ where: { companyId, appointmentDate: { gte: from, lt: to }, status: "CANCELLED", ...professionalFilter } }),
    prisma.appointment.count({ where: { companyId, appointmentDate: { gte: from, lt: to }, status: "NO_SHOW", ...professionalFilter } }),
  ]);

  return {
    revenue,
    revenueChangePercent: percentChange(revenue, prevRevenue),
    appointmentsCount,
    completedCount,
    pendingCount,
    confirmedCount,
    cancelledCount,
    noShowCount,
    ticketMedio: completedCount > 0 ? revenue / completedCount : 0,
  };
}

export type RevenuePoint = { label: string; amount: number };

/** Série do faturamento no período — acumulado por hora em "hoje", por dia nos demais. */
export async function getRevenueTimeSeries(companyId: string, period: DashboardPeriod, professionalId?: string): Promise<RevenuePoint[]> {
  const { from, to } = resolveDashboardRange(period);
  const rows = await prisma.financialTransaction.findMany({
    where: {
      companyId,
      type: "INCOME",
      transactionDate: { gte: from, lt: to },
      ...(professionalId ? { appointment: { professionalId } } : {}),
    },
    select: { transactionDate: true, amount: true },
  });

  if (period === "today" || isDayPeriod(period)) {
    const byHour = new Map<number, number>();
    for (const r of rows) {
      const h = r.transactionDate.getUTCHours();
      byHour.set(h, (byHour.get(h) ?? 0) + toNumber(r.amount));
    }
    let running = 0;
    // Hoje só vai até a hora atual; um dia passado mostra as 24 horas.
    const isToday = !isDayPeriod(period) || period.slice(4) === shopNow().toISOString().slice(0, 10);
    const lastHour = isToday ? new Date().getUTCHours() : 23;
    const points: RevenuePoint[] = [];
    for (let h = 0; h <= lastHour; h++) {
      running += byHour.get(h) ?? 0;
      points.push({ label: `${String(h).padStart(2, "0")}h`, amount: running });
    }
    return points;
  }

  const byDay = new Map<string, number>();
  for (const r of rows) {
    const key = r.transactionDate.toISOString().slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + toNumber(r.amount));
  }
  const points: RevenuePoint[] = [];
  for (let d = new Date(from); d < to; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    const label = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    points.push({ label, amount: byDay.get(key) ?? 0 });
  }
  return points;
}

export type ServiceBreakdownItem = { name: string; revenue: number; count: number };

/** Receita e quantidade por serviço, no período — só considera atendimentos concluídos. */
export async function getServiceBreakdown(companyId: string, period: DashboardPeriod, professionalId?: string): Promise<ServiceBreakdownItem[]> {
  const { from, to } = resolveDashboardRange(period);
  const rows = await prisma.appointmentService.findMany({
    where: {
      appointment: {
        companyId,
        status: "COMPLETED",
        appointmentDate: { gte: from, lt: to },
        ...(professionalId ? { professionalId } : {}),
      },
    },
    select: { serviceName: true, priceAtBooking: true },
  });

  const map = new Map<string, ServiceBreakdownItem>();
  for (const r of rows) {
    const cur = map.get(r.serviceName) ?? { name: r.serviceName, revenue: 0, count: 0 };
    cur.revenue += toNumber(r.priceAtBooking);
    cur.count += 1;
    map.set(r.serviceName, cur);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

/** Agenda completa de hoje (todos os status), para a visão do dia. */
export async function getTodayAgenda(companyId: string, professionalId?: string) {
  const today = dateOnlyUTC(shopNow());
  return prisma.appointment.findMany({
    where: { companyId, appointmentDate: today, ...(professionalId ? { professionalId } : {}) },
    orderBy: { startTime: "asc" },
    include: { customer: true, professional: true, services: true },
  });
}

/** O próximo atendimento a partir de agora (pendente ou confirmado). */
export async function getNextAppointment(companyId: string, professionalId?: string) {
  return prisma.appointment.findFirst({
    where: {
      companyId,
      status: { in: ["PENDING", "CONFIRMED"] },
      startTime: { gte: shopNow() },
      ...(professionalId ? { professionalId } : {}),
    },
    orderBy: { startTime: "asc" },
    include: { customer: true, professional: true, services: true },
  });
}

export type ProfessionalOccupancy = {
  id: string;
  name: string;
  percent: number;
  working: boolean;
};

/** Ocupação de hoje: minutos de agenda ocupados vs. minutos disponíveis no expediente. */
export async function getOccupancyToday(
  companyId: string,
  professionalId?: string
): Promise<{ overallPercent: number; perProfessional: ProfessionalOccupancy[] }> {
  const today = dateOnlyUTC(shopNow());
  const weekday = today.getUTCDay();
  const professionals = await prisma.professional.findMany({
    where: { companyId, active: true, ...(professionalId ? { id: professionalId } : {}) },
    orderBy: { name: "asc" },
  });

  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  };

  // Antes: 3 queries por profissional (1 + 3N no total). Agora: 3 queries fixas —
  // working hours e folgas de todo mundo via findMany (professionalId_weekday é
  // único por profissional, então findMany com weekday fixo dá no máximo 1 linha
  // por profissional) e a soma de minutos agendados via groupBy.
  const professionalIds = professionals.map((b) => b.id);
  const [workingHours, timeOffs, bookedGroups, todayMarks] = await Promise.all([
    prisma.professionalWorkingHour.findMany({ where: { professionalId: { in: professionalIds }, weekday } }),
    prisma.professionalTimeOff.findMany({ where: { professionalId: { in: professionalIds }, startDate: { lte: today }, endDate: { gte: today } } }),
    prisma.appointment.groupBy({
      by: ["professionalId"],
      where: { companyId, professionalId: { in: professionalIds }, appointmentDate: today, status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] } },
      _sum: { totalDurationMin: true },
    }),
    // Feriado / folga marcado na agenda para hoje (da manicure toda ou de um profissional): o dia inteiro fechado.
    // Lembrete não fecha a agenda: só feriado/folga/fora de expediente contam.
    prisma.calendarDayMark.findMany({ where: { companyId, date: today, startTime: null, kind: { not: "REMINDER" } } }),
  ]);

  const workingHourByProfessional = new Map(workingHours.map((w) => [w.professionalId, w]));
  const professionalsWithTimeOff = new Set(timeOffs.map((t) => t.professionalId));
  for (const mark of todayMarks) {
    if (mark.professionalId) professionalsWithTimeOff.add(mark.professionalId);
    else for (const id of professionalIds) professionalsWithTimeOff.add(id);
  }
  const bookedByProfessional = new Map(bookedGroups.map((g) => [g.professionalId, g._sum.totalDurationMin ?? 0]));

  const perProfessionalRaw = professionals.map((professional) => {
    const workingHour = workingHourByProfessional.get(professional.id);
    const working = !!workingHour && !professionalsWithTimeOff.has(professional.id);
    let availableMinutes = 0;
    if (working && workingHour) {
      let total = toMinutes(workingHour.endTime) - toMinutes(workingHour.startTime);
      if (workingHour.breakStart && workingHour.breakEnd) {
        total -= toMinutes(workingHour.breakEnd) - toMinutes(workingHour.breakStart);
      }
      availableMinutes = Math.max(0, total);
    }
    const bookedMinutes = bookedByProfessional.get(professional.id) ?? 0;

    return { id: professional.id, name: professional.name, working, availableMinutes, bookedMinutes };
  });

  const workingProfessionals = perProfessionalRaw.filter((b) => b.working);
  const totalAvailable = workingProfessionals.reduce((s, b) => s + b.availableMinutes, 0);
  const totalBooked = workingProfessionals.reduce((s, b) => s + b.bookedMinutes, 0);

  return {
    overallPercent: totalAvailable > 0 ? Math.min(100, Math.round((totalBooked / totalAvailable) * 100)) : 0,
    perProfessional: perProfessionalRaw.map((b) => ({
      id: b.id,
      name: b.name,
      working: b.working,
      percent: b.availableMinutes > 0 ? Math.min(100, Math.round((b.bookedMinutes / b.availableMinutes) * 100)) : 0,
    })),
  };
}

export type ProfessionalPerformanceItem = {
  id: string;
  name: string;
  revenue: number;
  completed: number;
  cancelled: number;
  avgTicket: number;
};

/**
 * Desempenho de cada profissional ativo no período (faturamento, atendimentos,
 * ticket médio). Antes: 1 + 3N queries (3 por profissional). Agora: 3 queries
 * fixas — groupBy de status por profissional e groupBy de receita por profissional.
 */
export async function getProfessionalPerformance(companyId: string, period: DashboardPeriod): Promise<ProfessionalPerformanceItem[]> {
  const { from, to } = resolveDashboardRange(period);
  const professionals = await prisma.professional.findMany({ where: { companyId, active: true }, orderBy: { name: "asc" } });
  const professionalIds = professionals.map((b) => b.id);

  const [statusCounts, incomeGroups] = await Promise.all([
    prisma.appointment.groupBy({
      by: ["professionalId", "status"],
      where: {
        companyId,
        professionalId: { in: professionalIds },
        appointmentDate: { gte: from, lt: to },
        status: { in: ["COMPLETED", "CANCELLED"] },
      },
      _count: { _all: true },
    }),
    prisma.financialTransaction.groupBy({
      by: ["professionalId"],
      where: { companyId, type: "INCOME", transactionDate: { gte: from, lt: to }, professionalId: { in: professionalIds } },
      _sum: { amount: true },
    }),
  ]);

  const completedByProfessional = new Map<string, number>();
  const cancelledByProfessional = new Map<string, number>();
  for (const row of statusCounts) {
    if (row.status === "COMPLETED") completedByProfessional.set(row.professionalId, row._count._all);
    if (row.status === "CANCELLED") cancelledByProfessional.set(row.professionalId, row._count._all);
  }
  const revenueByProfessional = new Map<string, number>();
  for (const row of incomeGroups) {
    if (row.professionalId) revenueByProfessional.set(row.professionalId, toNumber(row._sum.amount));
  }

  const items = professionals.map((professional) => {
    const completed = completedByProfessional.get(professional.id) ?? 0;
    const cancelled = cancelledByProfessional.get(professional.id) ?? 0;
    const revenue = revenueByProfessional.get(professional.id) ?? 0;
    return { id: professional.id, name: professional.name, revenue, completed, cancelled, avgTicket: completed > 0 ? revenue / completed : 0 };
  });

  return items.sort((a, b) => b.revenue - a.revenue);
}

export type CustomerInsights = {
  totalCustomers: number;
  newCustomers: number;
  newCustomersChangePercent: number | null;
  servedCount: number;
  returningCount: number;
  returningPercent: number | null;
};

/** Base de clientes: total, novos no período, e quantos atendidos no período já eram clientes antigos. */
export async function getCustomerInsights(companyId: string, period: DashboardPeriod, professionalId?: string): Promise<CustomerInsights> {
  const { from, to, prevFrom, prevTo } = resolveDashboardRange(period);

  const [totalCustomers, newCustomers, prevNewCustomers, servedDistinct] = await Promise.all([
    prisma.customer.count({ where: { companyId } }),
    prisma.customer.count({ where: { companyId, createdAt: { gte: from, lt: to } } }),
    prisma.customer.count({ where: { companyId, createdAt: { gte: prevFrom, lt: prevTo } } }),
    prisma.appointment.findMany({
      where: { companyId, status: "COMPLETED", appointmentDate: { gte: from, lt: to }, ...(professionalId ? { professionalId } : {}) },
      select: { customerId: true },
      distinct: ["customerId"],
    }),
  ]);

  const servedIds = servedDistinct.map((a) => a.customerId).filter((id): id is string => id !== null);
  let returningCount = 0;
  if (servedIds.length > 0) {
    const priorVisits = await prisma.appointment.findMany({
      where: { companyId, customerId: { in: servedIds }, status: "COMPLETED", appointmentDate: { lt: from } },
      select: { customerId: true },
      distinct: ["customerId"],
    });
    returningCount = priorVisits.length;
  }

  return {
    totalCustomers,
    newCustomers,
    newCustomersChangePercent: percentChange(newCustomers, prevNewCustomers),
    servedCount: servedIds.length,
    returningCount,
    returningPercent: servedIds.length > 0 ? Math.round((returningCount / servedIds.length) * 100) : null,
  };
}

export type ActivityItem = {
  id: string;
  kind: "payment" | "created" | "completed" | "customer";
  title: string;
  subtitle: string;
  at: string;
  amount?: number;
};

/** Timeline de atividade recente, combinando pagamentos, agendamentos e novos clientes. */
export async function getRecentActivity(companyId: string, limit = 8, professionalId?: string): Promise<ActivityItem[]> {
  const [payments, created, completed, customers] = await Promise.all([
    prisma.payment.findMany({
      where: { companyId, ...(professionalId ? { appointment: { professionalId } } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { customer: true },
    }),
    prisma.appointment.findMany({
      where: { companyId, ...(professionalId ? { professionalId } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { customer: true },
    }),
    prisma.appointment.findMany({
      where: { companyId, status: "COMPLETED", completedAt: { not: null }, ...(professionalId ? { professionalId } : {}) },
      orderBy: { completedAt: "desc" },
      take: limit,
      include: { customer: true },
    }),
    // Novo cliente na base não é atribuível a um profissional específico —
    // omitido da atividade quando a visão já está restrita a um profissional.
    professionalId ? Promise.resolve([]) : prisma.customer.findMany({ where: { companyId }, orderBy: { createdAt: "desc" }, take: limit }),
  ]);

  const items: ActivityItem[] = [
    ...payments.map((p) => ({
      id: `pay-${p.id}`,
      kind: "payment" as const,
      title: "Pagamento recebido",
      subtitle: p.customer?.fullName ?? "Cliente avulso",
      at: p.createdAt.toISOString(),
      amount: toNumber(p.amount),
    })),
    ...created.map((a) => ({
      id: `apt-${a.id}`,
      kind: "created" as const,
      title: "Novo agendamento",
      subtitle: appointmentClientName(a),
      at: a.createdAt.toISOString(),
    })),
    ...completed.map((a) => ({
      id: `cmp-${a.id}`,
      kind: "completed" as const,
      title: "Atendimento concluído",
      subtitle: appointmentClientName(a),
      at: (a.completedAt as Date).toISOString(),
    })),
    ...customers.map((c) => ({
      id: `cus-${c.id}`,
      kind: "customer" as const,
      title: "Novo cliente",
      subtitle: c.fullName,
      at: c.createdAt.toISOString(),
    })),
  ];

  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, limit);
}
