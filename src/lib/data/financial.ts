import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/serialize";
import { breakdownByMethod, type IncomeRow } from "@/lib/payment-breakdown";
import { dayRange, isDayPeriod, type DayPeriod } from "@/lib/day-period";

export type BasePeriodFilter = "today" | "week" | "month" | "year" | "all";
/** Os atalhos, ou um dia escolhido no calendário ("day:2026-12-01"). */
export type PeriodFilter = BasePeriodFilter | DayPeriod;

function dateOnlyUTC(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function periodToDates(period: PeriodFilter): { from?: Date; to?: Date } {
  const today = dateOnlyUTC(shopNow());
  const to = new Date(today);
  to.setUTCDate(to.getUTCDate() + 1);

  if (isDayPeriod(period)) {
    const { from, to: dayTo } = dayRange(period.slice(4));
    return { from, to: dayTo };
  }
  if (period === "today") return { from: today, to };
  if (period === "week") {
    const from = new Date(today);
    from.setUTCDate(from.getUTCDate() - 7);
    return { from, to };
  }
  if (period === "month") {
    const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    return { from, to };
  }
  if (period === "year") {
    const from = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
    return { from, to };
  }
  return {};
}

/** Marca despesas pendentes vencidas como OVERDUE (Regra de negócio de despesas). */
export async function syncOverdueExpenses() {
  await prisma.expense.updateMany({
    where: { status: "PENDING", dueDate: { lt: new Date() } },
    data: { status: "OVERDUE" },
  });
}

export async function getCashFlow(companyId: string, period: PeriodFilter) {
  const { from, to } = periodToDates(period);
  const where = from && to ? { companyId, transactionDate: { gte: from, lt: to } } : { companyId };

  const [incomeAgg, expenseAgg] = await Promise.all([
    prisma.financialTransaction.aggregate({ where: { ...where, type: "INCOME" }, _sum: { amount: true } }),
    prisma.financialTransaction.aggregate({ where: { ...where, type: "EXPENSE" }, _sum: { amount: true } }),
  ]);

  const income = toNumber(incomeAgg._sum.amount);
  const expense = toNumber(expenseAgg._sum.amount);

  return { income, expense, balance: income - expense };
}

export async function listTransactions(companyId: string, period: PeriodFilter = "month") {
  const { from, to } = periodToDates(period);
  const where = from && to ? { companyId, transactionDate: { gte: from, lt: to } } : { companyId };

  return prisma.financialTransaction.findMany({
    where,
    orderBy: { transactionDate: "desc" },
    include: { customer: true },
    take: 100,
  });
}

/**
 * Entradas do período separadas por forma de pagamento (débito, crédito, Pix, dinheiro…), com os
 * clientes de cada uma. Usa o mesmo livro-razão e o mesmo período do "Saldo" e das "Entradas" da
 * tela Financeiro — a soma das formas bate com as Entradas.
 */
export async function getIncomeByPaymentMethod(companyId: string, period: PeriodFilter) {
  const { from, to } = periodToDates(period);
  const where = from && to ? { companyId, transactionDate: { gte: from, lt: to } } : { companyId };

  const rows = await prisma.financialTransaction.findMany({
    where: { ...where, type: "INCOME" },
    select: {
      paymentMethod: true,
      amount: true,
      description: true,
      customerId: true,
      customer: { select: { fullName: true } },
      appointment: { select: { walkInName: true } },
    },
  });

  const incomeRows: IncomeRow[] = rows.map((r) => {
    const name = r.customer?.fullName ?? r.appointment?.walkInName ?? r.description;
    return {
      method: r.paymentMethod,
      amount: toNumber(r.amount),
      // Cliente cadastrado agrupa pelo cadastro; avulso/lançamento manual, pelo nome/descrição.
      clientKey: r.customerId ? `c:${r.customerId}` : `t:${name.trim().toLowerCase()}`,
      clientName: name,
    };
  });
  return breakdownByMethod(incomeRows);
}

export async function listExpenses(companyId: string) {
  await syncOverdueExpenses();
  return prisma.expense.findMany({ where: { companyId }, orderBy: { dueDate: "desc" } });
}

