import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/serialize";
import { periodToDates, type PeriodFilter } from "@/lib/data/financial";
import { isDayPeriod } from "@/lib/day-period";
import { bucketKey, bucketLabel, deltaPercent, previousPeriodRange, type BucketUnit } from "@/lib/professional-financial-helpers";

/**
 * Faturamento por profissional. A receita é atribuída ao profissional gravado no próprio lançamento
 * (`professionalId`) e, quando ele não está preenchido (lançamentos antigos, ou de antes dessa regra),
 * ao profissional do agendamento ou da venda de origem — assim o histórico não "some" do painel dele.
 * Receita manual sem agendamento/venda de origem fica em "sem profissional".
 */

/** Quantos lançamentos a lista do painel traz de uma vez (os totais sempre consideram todos). */
const MAX_LISTED = 300;

function dateRange(period: PeriodFilter) {
  const { from, to } = periodToDates(period);
  return from && to ? { transactionDate: { gte: from, lt: to } } : {};
}

/** Receitas do profissional: lançamento dele, ou sem profissional mas de agendamento/venda dele. */
function professionalIncomeWhere(companyId: string, professionalId: string, period: PeriodFilter): Prisma.FinancialTransactionWhereInput {
  return {
    companyId,
    type: "INCOME",
    ...dateRange(period),
    OR: [{ professionalId }, { professionalId: null, appointment: { professionalId } }, { professionalId: null, sale: { professionalId } }],
  };
}

export type ProfessionalRevenueRow = { professionalId: string; name: string; income: number; count: number };

/** Receita de cada profissional no período + o que não é de nenhum profissional, pra conferir com o total da esmalteria. */
export async function getProfessionalsRevenue(companyId: string, period: PeriodFilter) {
  const [professionals, rows] = await Promise.all([
    prisma.professional.findMany({ where: { companyId }, orderBy: { name: "asc" }, select: { id: true, name: true, active: true } }),
    prisma.financialTransaction.findMany({
      where: { companyId, type: "INCOME", ...dateRange(period) },
      select: { amount: true, professionalId: true, appointment: { select: { professionalId: true } }, sale: { select: { professionalId: true } } },
    }),
  ]);

  const byProfessional = new Map<string, { income: number; count: number }>();
  let unassigned = 0;
  let total = 0;
  for (const row of rows) {
    const amount = toNumber(row.amount);
    total += amount;
    const owner = row.professionalId ?? row.appointment?.professionalId ?? row.sale?.professionalId ?? null;
    if (!owner) {
      unassigned += amount;
      continue;
    }
    const entry = byProfessional.get(owner) ?? { income: 0, count: 0 };
    entry.income += amount;
    entry.count += 1;
    byProfessional.set(owner, entry);
  }

  const list: ProfessionalRevenueRow[] = professionals
    // Profissional inativo some do painel — a não ser que tenha faturado no período.
    .filter((b) => b.active || (byProfessional.get(b.id)?.income ?? 0) > 0)
    .map((b) => ({ professionalId: b.id, name: b.name, income: byProfessional.get(b.id)?.income ?? 0, count: byProfessional.get(b.id)?.count ?? 0 }));

  return { total, unassigned, professionals: list };
}

/** Painel financeiro de UM profissional (null se ele não é desta empresa). */
export async function getProfessionalFinancials(companyId: string, professionalId: string, period: PeriodFilter) {
  const professional = await prisma.professional.findFirst({ where: { id: professionalId, companyId }, select: { id: true, name: true, active: true } });
  if (!professional) return null;

  const [rows, company] = await Promise.all([
    prisma.financialTransaction.findMany({
      where: professionalIncomeWhere(companyId, professionalId, period),
      orderBy: { transactionDate: "desc" },
      select: {
        id: true,
        description: true,
        category: true,
        amount: true,
        paymentMethod: true,
        transactionDate: true,
        appointmentId: true,
        saleId: true,
        professionalId: true,
        customer: { select: { fullName: true } },
      },
    }),
    getProfessionalsRevenue(companyId, period),
  ]);

  // Período anterior (mesmo tamanho) pra mostrar se o profissional está faturando mais ou menos.
  const { from, to } = periodToDates(period);
  const prevRange = from && to ? previousPeriodRange(isDayPeriod(period) ? "today" : period, from, to) : null; // um dia escolhido compara com o dia anterior, igual a "hoje"
  const previousIncome = prevRange
    ? toNumber(
        (
          await prisma.financialTransaction.aggregate({
            where: {
              companyId,
              type: "INCOME",
              transactionDate: { gte: prevRange.from, lt: prevRange.to },
              OR: [{ professionalId }, { professionalId: null, appointment: { professionalId } }, { professionalId: null, sale: { professionalId } }],
            },
            _sum: { amount: true },
          })
        )._sum.amount
      )
    : null;

  const income = rows.reduce((sum, r) => sum + toNumber(r.amount), 0);
  const count = rows.length;

  const byCategory = new Map<string, number>();
  const byMethod = new Map<string, number>();
  const unit: BucketUnit = period === "year" || period === "all" ? "month" : "day";
  const byBucket = new Map<string, number>();
  for (const row of rows) {
    const amount = toNumber(row.amount);
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + amount);
    const method = row.paymentMethod ?? "OTHER";
    byMethod.set(method, (byMethod.get(method) ?? 0) + amount);
    const key = bucketKey(row.transactionDate, unit);
    byBucket.set(key, (byBucket.get(key) ?? 0) + amount);
  }

  const series = [...byBucket.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, value]) => ({ key, label: bucketLabel(key, unit), value }));

  return {
    professional,
    income,
    count,
    averageTicket: count > 0 ? income / count : 0,
    shareOfTotal: company.total > 0 ? (income / company.total) * 100 : 0,
    companyTotal: company.total,
    byCategory: [...byCategory.entries()].map(([category, value]) => ({ category, value })).sort((a, b) => b.value - a.value),
    byMethod: [...byMethod.entries()].map(([method, value]) => ({ method, value })).sort((a, b) => b.value - a.value),
    series,
    unit,
    previousIncome,
    deltaPct: previousIncome === null ? null : deltaPercent(income, previousIncome),
    /** Todos os profissionais ativos — pro atalho de trocar de profissional e pro seletor de "profissional" ao editar. */
    professionals: company.professionals.map((b) => ({ id: b.professionalId, name: b.name, income: b.income })),
    /** Serializável (vai pra um componente cliente): sem Decimal nem Date. */
    transactions: rows.slice(0, MAX_LISTED).map((r) => ({
      id: r.id,
      description: r.description,
      category: r.category,
      amount: toNumber(r.amount),
      paymentMethod: r.paymentMethod,
      date: r.transactionDate.toISOString().slice(0, 10),
      origin: (r.saleId ? "sale" : r.appointmentId ? "appointment" : "manual") as "sale" | "appointment" | "manual",
      professionalId: r.professionalId,
      customerName: r.customer?.fullName ?? null,
    })),
    totalTransactions: count,
  };
}
