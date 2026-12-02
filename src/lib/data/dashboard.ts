import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/serialize";
import { periodToDates } from "@/lib/data/financial";

function dateOnlyUTC(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Comparativo de profissionais no mês corrente (atendimentos, cancelamentos e
 * receita). Antes: 1 query pra listar profissionais + 3 queries por profissional
 * (3N+1 no total). Agora: 1 query pra listar profissionais + 1 groupBy de
 * status por profissional + 1 findMany de transações de receita — 3 queries
 * fixas, independente do número de profissionais.
 */
export async function getProfessionalComparison(companyId: string) {
  const { from, to } = periodToDates("month");
  const professionals = await prisma.professional.findMany({ where: { companyId, active: true }, orderBy: { name: "asc" } });
  const professionalIds = professionals.map((b) => b.id);

  const [statusCounts, incomeTxs] = await Promise.all([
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
    // Receita fica em FinancialTransaction ligada ao agendamento (não dá pra
    // groupBy direto pela relação), então busca tudo de uma vez e soma em JS.
    prisma.financialTransaction.findMany({
      where: {
        companyId,
        type: "INCOME",
        transactionDate: { gte: from, lt: to },
        appointment: { professionalId: { in: professionalIds } },
      },
      select: { amount: true, appointment: { select: { professionalId: true } } },
    }),
  ]);

  const completedByProfessional = new Map<string, number>();
  const cancelledByProfessional = new Map<string, number>();
  for (const row of statusCounts) {
    if (row.status === "COMPLETED") completedByProfessional.set(row.professionalId, row._count._all);
    if (row.status === "CANCELLED") cancelledByProfessional.set(row.professionalId, row._count._all);
  }

  const revenueByProfessional = new Map<string, number>();
  for (const tx of incomeTxs) {
    const professionalId = tx.appointment?.professionalId;
    if (!professionalId) continue;
    revenueByProfessional.set(professionalId, (revenueByProfessional.get(professionalId) ?? 0) + toNumber(tx.amount));
  }

  return professionals.map((professional) => {
    const completed = completedByProfessional.get(professional.id) ?? 0;
    const cancelled = cancelledByProfessional.get(professional.id) ?? 0;
    const revenue = revenueByProfessional.get(professional.id) ?? 0;
    const avgTicket = completed > 0 ? revenue / completed : 0;
    return { id: professional.id, name: professional.name, completed, cancelled, revenue, avgTicket };
  });
}

export async function getDashboardAlerts(companyId: string, professionalId?: string) {
  const today = dateOnlyUTC(shopNow());

  const [pendingConfirmation, overdueExpenses, goalsAtRiskCount, unpaidCompleted] = await Promise.all([
    prisma.appointment.count({ where: { companyId, status: "PENDING", ...(professionalId ? { professionalId } : {}) } }),
    // Despesas são do negócio, não de um profissional — não faz sentido num login de profissional (que nem vê Financeiro).
    professionalId ? Promise.resolve(0) : prisma.expense.count({ where: { companyId, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { lt: today } } }),
    prisma.financialGoal.count({ where: { companyId, status: "AT_RISK", ...(professionalId ? { professionalId } : {}) } }),
    prisma.appointment.count({ where: { companyId, status: "COMPLETED", payments: { none: {} }, ...(professionalId ? { professionalId } : {}) } }),
  ]);

  return { pendingConfirmation, overdueExpenses, goalsAtRiskCount, unpaidCompleted };
}
