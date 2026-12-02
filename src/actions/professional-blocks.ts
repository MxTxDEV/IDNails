"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminContext, type CompanyUser } from "@/lib/require-admin";
import { dateOnly, timeOnDate } from "@/lib/availability";
import { findAndOfferNextCandidate } from "@/lib/waitlist-engine";
import { appointmentClientName } from "@/lib/appointment-client";
import { formatTime } from "@/lib/utils";
import { logAudit } from "@/lib/audit";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

// Mesmo conjunto usado como "agendamento ativo" em src/lib/availability.ts —
// um agendamento ativo dentro da janela de um novo bloqueio tem que ser
// tratado explicitamente (nunca cancelado sozinho, ver Regra 27).
const ACTIVE_APPOINTMENT_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED"] as const;

/**
 * Profissional só gerencia bloqueios da própria agenda; ADMIN gerencia
 * qualquer profissional da empresa. Validado sempre no backend — nunca confiar
 * só no que o frontend esconde/mostra.
 */
async function assertCanManageProfessionalBlocks(user: CompanyUser, professionalId: string) {
  const professional = await prisma.professional.findFirst({ where: { id: professionalId, companyId: user.companyId } });
  if (!professional) throw new Error("Profissional não encontrado.");
  if (user.role === "PROFESSIONAL" && professional.userId !== user.id) {
    throw new Error("Você só pode gerenciar bloqueios da própria agenda.");
  }
  return professional;
}

const blockSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Horário inicial inválido."),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Horário final inválido."),
  reason: z.string().optional().or(z.literal("")),
});

async function validateAndBuildBlockWindow(
  professionalId: string,
  data: z.infer<typeof blockSchema>,
  excludeBlockId?: string
): Promise<{ ok: true; day: Date; startTime: Date; endTime: Date } | { ok: false; error: string }> {
  const day = dateOnly(new Date(`${data.date}T00:00:00.000Z`));
  const startTime = timeOnDate(day, data.startTime);
  const endTime = timeOnDate(day, data.endTime);

  // Regra 25: início >= fim é sempre inválido — isso também descarta, por
  // construção, qualquer tentativa de bloqueio que atravesse a meia-noite
  // (início e fim vivem sempre no mesmo dia aqui).
  if (startTime >= endTime) {
    return { ok: false, error: "O horário final precisa ser depois do horário inicial." };
  }

  // Regra 26: sobreposição com outro bloqueio do mesmo profissional, convenção [start, end).
  const overlappingBlock = await prisma.professionalBlock.findFirst({
    where: {
      professionalId,
      date: day,
      id: excludeBlockId ? { not: excludeBlockId } : undefined,
      startTime: { lt: endTime },
      endTime: { gt: startTime },
    },
  });
  if (overlappingBlock) {
    return { ok: false, error: `Já existe um bloqueio nesse período (${formatTime(overlappingBlock.startTime)}–${formatTime(overlappingBlock.endTime)}).` };
  }

  // Regra 27: nunca apagar/cancelar agendamento silenciosamente — só recusa e informa.
  const affectedAppointments = await prisma.appointment.findMany({
    where: {
      professionalId,
      appointmentDate: day,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      startTime: { lt: endTime },
      endTime: { gt: startTime },
    },
    include: { customer: true },
    take: 5,
  });
  if (affectedAppointments.length > 0) {
    const names = affectedAppointments.map((a) => `${appointmentClientName(a)} às ${formatTime(a.startTime)}`).join(", ");
    return {
      ok: false,
      error: `Não é possível bloquear: há agendamento(s) nesse período (${names}). Cancele ou remarque antes de bloquear.`,
    };
  }

  // Regra 28: reserva temporária (HOLD) ativa da lista de espera no período.
  const activeHold = await prisma.waitlistEntry.findFirst({
    where: {
      offeredProfessionalId: professionalId,
      status: "OFFERED",
      holdExpiresAt: { gt: new Date() },
      offeredStartTime: { lt: endTime },
      offeredEndTime: { gt: startTime },
    },
  });
  if (activeHold) {
    return {
      ok: false,
      error: "Há uma reserva temporária da lista de espera em andamento nesse período. Tente novamente em alguns minutos.",
    };
  }

  return { ok: true, day, startTime, endTime };
}

export async function createProfessionalBlockAction(professionalId: string, _prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    await assertCanManageProfessionalBlocks(user, professionalId);
    const data = blockSchema.parse({
      date: formData.get("date"),
      startTime: formData.get("startTime"),
      endTime: formData.get("endTime"),
      reason: formData.get("reason"),
    });

    const window = await validateAndBuildBlockWindow(professionalId, data);
    if (!window.ok) return actionError(new Error(window.error));

    const block = await prisma.professionalBlock.create({
      data: {
        companyId: user.companyId,
        professionalId,
        date: window.day,
        startTime: window.startTime,
        endTime: window.endTime,
        reason: data.reason || null,
        createdByUserId: user.id,
      },
    });

    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "professional_block_created",
      entityType: "professional_block",
      entityId: block.id,
      metadata: { professionalId, date: data.date, startTime: data.startTime, endTime: data.endTime },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath(`/admin/professionals/${professionalId}`);
  return actionSuccess();
}

export async function updateProfessionalBlockAction(
  professionalId: string,
  blockId: string,
  _prev: ActionResult | undefined,
  formData: FormData
): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    await assertCanManageProfessionalBlocks(user, professionalId);
    const existing = await prisma.professionalBlock.findFirst({ where: { id: blockId, professionalId } });
    if (!existing) return actionError(new Error("Bloqueio não encontrado."));

    const data = blockSchema.parse({
      date: formData.get("date"),
      startTime: formData.get("startTime"),
      endTime: formData.get("endTime"),
      reason: formData.get("reason"),
    });

    const window = await validateAndBuildBlockWindow(professionalId, data, blockId);
    if (!window.ok) return actionError(new Error(window.error));

    await prisma.professionalBlock.update({
      where: { id: blockId },
      data: { date: window.day, startTime: window.startTime, endTime: window.endTime, reason: data.reason || null },
    });

    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "professional_block_updated",
      entityType: "professional_block",
      entityId: blockId,
      metadata: { professionalId, date: data.date, startTime: data.startTime, endTime: data.endTime },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath(`/admin/professionals/${professionalId}`);
  return actionSuccess();
}

export async function deleteProfessionalBlockAction(professionalId: string, blockId: string): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    await assertCanManageProfessionalBlocks(user, professionalId);

    const existing = await prisma.professionalBlock.findFirst({ where: { id: blockId, professionalId } });
    if (!existing) return actionError(new Error("Bloqueio não encontrado."));

    await prisma.professionalBlock.delete({ where: { id: blockId } });
    await logAudit({ companyId: user.companyId, userId: user.id, action: "professional_block_deleted", entityType: "professional_block", entityId: blockId });

    // Remover um bloqueio também libera capacidade — vale a pena checar a
    // lista de espera, mesma lógica de um cancelamento de agendamento.
    await findAndOfferNextCandidate(user.companyId, professionalId, existing.date).catch((error) => {
      console.error("[waitlist] falha ao processar vaga liberada por remoção de bloqueio:", error);
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath(`/admin/professionals/${professionalId}`);
  return actionSuccess();
}
