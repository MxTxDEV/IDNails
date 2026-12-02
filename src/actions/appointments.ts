"use server";

import { shopNow } from "@/lib/shop-time";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminContext } from "@/lib/require-admin";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { hasSchedulingConflict } from "@/lib/availability";
import { findAndOfferNextCandidate } from "@/lib/waitlist-engine";
import { toNumber } from "@/lib/serialize";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { notifyAppointmentScheduledByShop } from "@/lib/shop-booking-notices";
import { notifyAppointmentRequestReceived } from "@/lib/request-received-notice";
import { loadCustomerSlotConfig } from "@/lib/customer-slot-settings";
import { hhmmToMin, isOnCustomerGrid, type CustomerSlotConfig } from "@/lib/customer-slots";
import { appointmentClientName } from "@/lib/appointment-client";
import { formatCurrency, formatDate, formatTime } from "@/lib/utils";
import {
  sendAppointmentCancellation,
  sendAppointmentConfirmation,
  sendNewAppointmentAlertToShop,
} from "@/lib/whatsapp";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

const createSchema = z
  .object({
    customerId: z.string().min(1).optional(),
    // Cliente não cadastrado (só o admin/profissional cria assim): o nome vai
    // direto no agendamento, sem registro em Customer.
    walkInName: z.string().trim().min(2, "Informe o nome do cliente.").max(120).optional(),
    professionalId: z.string().min(1),
    serviceIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um serviço."),
    startTimeIso: z.string().min(1),
    notes: z.string().optional(),
  })
  .refine((v) => Boolean(v.customerId) !== Boolean(v.walkInName), {
    message: "Informe um cliente cadastrado ou o nome de um cliente avulso.",
    path: ["customerId"],
  });

type CreateAppointmentInput = z.infer<typeof createSchema>;

/**
 * Exportado para ser reaproveitado pela confirmação de oferta da lista de
 * espera (src/actions/waitlist.ts) — a confirmação vira um agendamento de
 * verdade pelo MESMO fluxo normal de criação, nunca um sistema paralelo.
 * `excludeWaitlistEntryId` exclui o próprio HOLD do candidato da checagem de
 * conflito (senão a oferta que ele está confirmando apareceria como
 * "ocupada" por ele mesmo).
 */
export async function createAppointmentCore(
  input: CreateAppointmentInput,
  companyId: string,
  options?: {
    excludeWaitlistEntryId?: string;
    /** Só o painel: aceita fora do expediente/intervalo. */
    allowOutsideHours?: boolean;
    /** Portal do cliente: o horário tem que estar na grade que a esmalteria escolheu (45 em 45 min, etc.). */
    customerGrid?: CustomerSlotConfig;
    /** Marcação em lote (datas de uma recorrência): sem um aviso de "novo agendamento" por data — a equipe já sabe o que está criando. */
    quiet?: boolean;
  }
): Promise<ActionResult<{ id: string }>> {
  try {
    const data = createSchema.parse(input);

    const [customer, professional, services] = await Promise.all([
      data.customerId ? prisma.customer.findFirst({ where: { id: data.customerId, companyId } }) : Promise.resolve(null),
      prisma.professional.findFirst({ where: { id: data.professionalId, companyId } }),
      prisma.service.findMany({ where: { id: { in: data.serviceIds }, companyId, active: true } }),
    ]);

    if (data.customerId && !customer) return actionError(new Error("Cliente não encontrado."));
    if (!professional || !professional.active) return actionError(new Error("Profissional indisponível."));
    if (services.length !== data.serviceIds.length) return actionError(new Error("Um ou mais serviços não estão disponíveis."));

    // Decimal.js em vez de soma float — evita erro de arredondamento
    // acumulado em dinheiro antes de gravar num Decimal(10,2).
    const totalPrice = services.reduce((sum, s) => sum.add(s.price), new Prisma.Decimal(0));
    const totalDuration = services.reduce((sum, s) => sum + s.durationMinutes, 0);

    const startTime = new Date(data.startTimeIso);
    const endTime = new Date(startTime.getTime() + totalDuration * 60_000);
    const appointmentDate = new Date(Date.UTC(startTime.getUTCFullYear(), startTime.getUTCMonth(), startTime.getUTCDate()));

    if (startTime.getTime() < shopNow().getTime() - 60_000) {
      return actionError(new Error("Não é possível agendar em um horário no passado."));
    }

    // Cliente só marca nos horários da grade da esmalteria — mesmo que alguém chame a ação por fora da tela.
    if (options?.customerGrid && !options.allowOutsideHours) {
      const workingHour = await prisma.professionalWorkingHour.findUnique({
        where: { professionalId_weekday: { professionalId: data.professionalId, weekday: appointmentDate.getUTCDay() } },
        select: { startTime: true },
      });
      const startMin = startTime.getUTCHours() * 60 + startTime.getUTCMinutes();
      if (!workingHour || !isOnCustomerGrid(startMin, hhmmToMin(workingHour.startTime), options.customerGrid)) {
        return actionError(new Error("Esse horário não está disponível para agendamento online. Escolha um dos horários mostrados."));
      }
    }

    const conflict = await hasSchedulingConflict({
      professionalId: data.professionalId,
      startTime,
      endTime,
      excludeWaitlistEntryId: options?.excludeWaitlistEntryId,
      allowOutsideHours: options?.allowOutsideHours,
    });
    if (conflict) {
      return actionError(new Error("Esse horário acabou de ser reservado por outro cliente. Escolha outro horário."));
    }

    // Isolamento Serializable: sob o nível padrão (Read Committed), duas
    // requisições concorrentes poderiam ambas passar pela checagem de
    // conflito antes que qualquer uma inserisse sua linha, resultando em
    // double-booking do mesmo profissional/horário. Serializable faz o Postgres
    // detectar esse conflito e abortar uma das transações (P2034), tratado
    // abaixo como o mesmo erro amigável de horário indisponível.
    const appointment = await prisma.$transaction(
      async (tx) => {
        const conflictInTx = await hasSchedulingConflict(
          { professionalId: data.professionalId, startTime, endTime, excludeWaitlistEntryId: options?.excludeWaitlistEntryId, allowOutsideHours: options?.allowOutsideHours },
          tx
        );
        if (conflictInTx) throw new Error("CONFLICT");

        return tx.appointment.create({
          data: {
            companyId,
            customerId: data.customerId,
            walkInName: data.walkInName,
            professionalId: data.professionalId,
            appointmentDate,
            startTime,
            endTime,
            totalPrice,
            totalDurationMin: totalDuration,
            status: "PENDING",
            notes: data.notes || undefined,
            services: {
              create: services.map((s) => ({
                serviceId: s.id,
                serviceName: s.name,
                priceAtBooking: s.price,
                durationAtBooking: s.durationMinutes,
              })),
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    const clientName = customer?.fullName ?? data.walkInName ?? "Cliente avulso";

    await logAudit({
      companyId,
      action: "appointment_created",
      entityType: "appointment",
      entityId: appointment.id,
      appointmentId: appointment.id,
      // metadata é Json — Decimal não serializa como InputJsonValue, converte pra number aqui.
      metadata: { customerId: customer?.id ?? null, walkInName: data.walkInName ?? null, professionalId: professional.id, totalPrice: toNumber(totalPrice) },
    });

    if (!options?.quiet) {
      await createNotification({
        companyId,
        title: "🔔 Novo agendamento",
        message: `${clientName} solicitou horário com ${professional.name} em ${formatDate(appointmentDate)} às ${formatTime(startTime)}.`,
        type: "NEW_APPOINTMENT",
        relatedEntityType: "appointment",
        relatedEntityId: appointment.id,
      });

      await sendNewAppointmentAlertToShop(companyId, {
        customerName: clientName,
        date: formatDate(appointmentDate),
        time: formatTime(startTime),
        professionalName: professional.name,
        services: services.map((s) => s.name),
        totalPrice: totalPrice.toFixed(2),
        status: "Aguardando confirmação",
      });
    }

    revalidatePath("/admin/appointments");
    revalidatePath("/portal/[company]", "layout");

    return actionSuccess({ id: appointment.id });
  } catch (error) {
    if (error instanceof Error && error.message === "CONFLICT") {
      return actionError(new Error("Esse horário acabou de ser reservado por outro cliente. Escolha outro horário."));
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return actionError(new Error("Esse horário acabou de ser reservado por outro cliente. Escolha outro horário."));
    }
    return actionError(error);
  }
}

/** Quantos horários dá pra marcar de uma vez (o mesmo cliente, na mesma tela). */
const MAX_BATCH_APPOINTMENTS = 5;

/**
 * Marca vários horários de uma vez para o MESMO cliente (ex: dois atendimentos seguidos — mãe e filha — ou um horário
 * depois do outro). Cada item tem seu profissional/serviços/horário/observação. Antes de gravar, confere se os horários
 * não batem entre si (o conflito com a agenda é conferido em cada criação); se algum falhar no meio, os que já
 * tinham sido criados são desfeitos — ou marca tudo, ou não marca nada.
 */
export async function createAppointmentsBatchCore(
  inputs: CreateAppointmentInput[],
  companyId: string,
  options?: { allowOutsideHours?: boolean; customerGrid?: CustomerSlotConfig }
): Promise<ActionResult<{ ids: string[] }>> {
  try {
    if (inputs.length === 0) return actionError(new Error("Escolha ao menos um horário."));
    if (inputs.length > MAX_BATCH_APPOINTMENTS) return actionError(new Error(`Dá pra marcar até ${MAX_BATCH_APPOINTMENTS} horários de uma vez.`));
    const parsed = inputs.map((input) => createSchema.parse(input));

    // Duração de cada item (soma dos serviços) para detectar horários que se atropelam entre si.
    const serviceIds = [...new Set(parsed.flatMap((p) => p.serviceIds))];
    const services = await prisma.service.findMany({ where: { id: { in: serviceIds }, companyId, active: true }, select: { id: true, durationMinutes: true } });
    const durationById = new Map(services.map((s) => [s.id, s.durationMinutes]));
    const ranges = parsed.map((p) => {
      const start = new Date(p.startTimeIso).getTime();
      const minutes = p.serviceIds.reduce((sum, id) => sum + (durationById.get(id) ?? 0), 0);
      return { professionalId: p.professionalId, start, end: start + minutes * 60_000 };
    });
    for (let i = 0; i < ranges.length; i += 1) {
      for (let j = i + 1; j < ranges.length; j += 1) {
        const a = ranges[i];
        const b = ranges[j];
        if (a.professionalId === b.professionalId && a.start < b.end && b.start < a.end) {
          return actionError(new Error(`Os horários ${i + 1} e ${j + 1} se sobrepõem no mesmo profissional. Ajuste um deles.`));
        }
      }
    }

    const createdIds: string[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const result = await createAppointmentCore(parsed[i], companyId, { allowOutsideHours: options?.allowOutsideHours, customerGrid: options?.customerGrid });
      if (!result.ok || !result.data) {
        if (createdIds.length > 0) {
          await prisma.appointment.deleteMany({ where: { id: { in: createdIds }, companyId } });
          revalidatePath("/admin/appointments");
        }
        const reason = !result.ok ? result.error : "não foi possível marcar.";
        return actionError(new Error(parsed.length > 1 ? `Horário ${i + 1}: ${reason} Nada foi marcado.` : reason));
      }
      createdIds.push(result.data.id);
    }
    return actionSuccess({ ids: createdIds });
  } catch (error) {
    return actionError(error);
  }
}

/** Portal do cliente: vários horários de uma vez (o customerId vem da sessão). */
export async function createAppointmentsAsCustomer(
  inputs: Omit<CreateAppointmentInput, "customerId" | "walkInName">[]
): Promise<ActionResult<{ ids: string[] }>> {
  const customer = await getCurrentCustomer();
  if (!customer) return actionError(new Error("Sessão expirada. Faça login novamente."));
  const result = await createAppointmentsBatchCore(
    inputs.map((input) => ({ ...input, customerId: customer.id })),
    customer.companyId,
    { customerGrid: await loadCustomerSlotConfig(customer.companyId) }
  );
  // Avisa o cliente no WhatsApp que o pedido foi recebido (nunca derruba o agendamento).
  if (result.ok && result.data) {
    for (const id of result.data.ids) {
      await notifyAppointmentRequestReceived(id, customer.companyId).catch((error) => {
        console.error("[whatsapp] falha ao avisar o cliente que o pedido foi recebido:", error);
      });
    }
  }
  return result;
}

/** Painel: vários horários de uma vez para o mesmo cliente (cadastrado ou avulso). */
export async function createAppointmentsAsAdmin(
  inputs: CreateAppointmentInput[],
  options?: { allowOutsideHours?: boolean }
): Promise<ActionResult<{ ids: string[] }>> {
  const user = await requireAdminContext();
  const result = await createAppointmentsBatchCore(inputs, user.companyId, { allowOutsideHours: options?.allowOutsideHours === true });
  if (result.ok && result.data) {
    for (const id of result.data.ids) {
      await notifyAppointmentScheduledByShop(id, user.companyId).catch((error) => {
        console.error("[whatsapp] falha ao avisar o cliente do agendamento feito pela esmalteria:", error);
      });
    }
  }
  return result;
}

/** Usado pelo portal do cliente — o customerId vem da sessão autenticada, nunca do cliente. */
export async function createAppointmentAsCustomer(
  input: Omit<CreateAppointmentInput, "customerId" | "walkInName">
): Promise<ActionResult<{ id: string }>> {
  const customer = await getCurrentCustomer();
  if (!customer) return actionError(new Error("Sessão expirada. Faça login novamente."));
  const result = await createAppointmentCore({ ...input, customerId: customer.id }, customer.companyId, {
    customerGrid: await loadCustomerSlotConfig(customer.companyId),
  });
  // Avisa o cliente no WhatsApp que o pedido foi recebido (nunca derruba o agendamento).
  if (result.ok && result.data) {
    await notifyAppointmentRequestReceived(result.data.id, customer.companyId).catch((error) => {
      console.error("[whatsapp] falha ao avisar o cliente que o pedido foi recebido:", error);
    });
  }
  return result;
}

/** Usado pelo painel administrativo, onde o admin escolhe o cliente manualmente. */
export async function createAppointmentAsAdmin(
  input: CreateAppointmentInput,
  options?: { allowOutsideHours?: boolean }
): Promise<ActionResult<{ id: string }>> {
  const user = await requireAdminContext();
  const result = await createAppointmentCore(input, user.companyId, { allowOutsideHours: options?.allowOutsideHours === true });
  // O profissional/recepção marcou pelo cliente: avisa o cliente no WhatsApp na hora (nunca derruba o agendamento).
  if (result.ok && result.data) {
    await notifyAppointmentScheduledByShop(result.data.id, user.companyId).catch((error) => {
      console.error("[whatsapp] falha ao avisar o cliente do agendamento feito pela esmalteria:", error);
    });
  }
  return result;
}

/** Edita a observação de um agendamento (ex: "manicure da filha Pedro"). Vazio apaga. */
export async function updateAppointmentNotesAction(appointmentId: string, notes: string): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    const text = notes.trim();
    if (text.length > 500) return actionError(new Error("Observação muito longa (máximo 500 caracteres)."));
    const updated = await prisma.appointment.updateMany({
      where: { id: appointmentId, companyId: user.companyId },
      data: { notes: text || null },
    });
    if (updated.count === 0) return actionError(new Error("Agendamento não encontrado."));
    await logAudit({ companyId: user.companyId, userId: user.id, action: "appointment_notes_updated", entityType: "appointment", entityId: appointmentId, appointmentId });
    revalidatePath("/admin/appointments");
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

async function loadAppointmentContext(appointmentId: string, companyId: string) {
  return prisma.appointment.findFirst({
    where: { id: appointmentId, companyId },
    include: { customer: true, professional: true, services: true },
  });
}

export async function confirmAppointmentAction(appointmentId: string): Promise<ActionResult> {
  try {
  const user = await requireAdminContext();
  const appt = await loadAppointmentContext(appointmentId, user.companyId);
  if (!appt) return actionError(new Error("Agendamento não encontrado."));
  if (appt.status !== "PENDING") {
    // Já confirmado (duplo clique / tela desatualizada): nada a fazer. Concluído/cancelado: avisa.
    if (appt.status === "CONFIRMED") return actionSuccess();
    return actionError(new Error("Este agendamento não está mais pendente."));
  }

  await prisma.appointment.updateMany({
    where: { id: appointmentId, companyId: user.companyId },
    data: { status: "CONFIRMED", confirmedAt: new Date() },
  });

  await logAudit({ companyId: user.companyId, userId: user.id, action: "appointment_confirmed", entityType: "appointment", entityId: appointmentId, appointmentId });

  await createNotification({
    companyId: user.companyId,
    title: "Agendamento confirmado",
    message: `Agendamento de ${appointmentClientName(appt)} confirmado para ${formatDate(appt.appointmentDate)}.`,
    type: "APPOINTMENT_CONFIRMED",
    relatedEntityType: "appointment",
    relatedEntityId: appointmentId,
  });

  // Cliente avulso não tem WhatsApp cadastrado — não há a quem enviar.
  if (appt.customer) {
    await sendAppointmentConfirmation(user.companyId, appt.customer.whatsapp, appt.customer.id, {
      customerName: appt.customer.fullName,
      date: formatDate(appt.appointmentDate),
      time: formatTime(appt.startTime),
      professionalName: appt.professional.name,
      services: appt.services.map((s) => s.serviceName),
      totalPrice: formatCurrency(appt.totalPrice.toString()).replace("R$", "").trim(),
    });
  }

  revalidatePath("/admin/appointments");
  revalidatePath("/portal/[company]", "layout");
  return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

export async function cancelAppointmentAdminAction(appointmentId: string, formData?: FormData): Promise<ActionResult> {
  void formData;
  try {
    const user = await requireAdminContext();
    const current = await prisma.appointment.findFirst({ where: { id: appointmentId, companyId: user.companyId }, select: { status: true } });
    if (!current) return actionError(new Error("Agendamento não encontrado."));
    // Duplo clique / tela desatualizada: já cancelado não cancela (nem avisa o cliente) de novo.
    if (current.status === "CANCELLED") return actionSuccess();
    if (current.status !== "PENDING" && current.status !== "CONFIRMED") {
      return actionError(new Error("Só dá pra cancelar um agendamento pendente ou confirmado."));
    }
    await cancelAppointmentCore(appointmentId, user.companyId, user.id);
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

export async function cancelAppointmentAsCustomerAction(appointmentId: string): Promise<ActionResult> {
  try {
    const customer = await getCurrentCustomer();
    if (!customer) return actionError(new Error("Sessão expirada."));
    const appt = await prisma.appointment.findFirst({ where: { id: appointmentId, companyId: customer.companyId } });
    if (!appt || appt.customerId !== customer.id) return actionError(new Error("Agendamento não encontrado."));
    if (appt.status === "COMPLETED" || appt.status === "CANCELLED") {
      return actionError(new Error("Este agendamento não pode mais ser cancelado."));
    }
    await cancelAppointmentCore(appointmentId, customer.companyId, null);
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Exportado para ser reaproveitado pelo cancelamento de uma ocorrência
 * recorrente (src/lib/recurring-engine.ts) — mesmo fluxo normal de
 * cancelamento, incluindo o gatilho automático da lista de espera.
 */
export async function cancelAppointmentCore(
  appointmentId: string,
  companyId: string,
  byUserId: string | null,
  /** `silent`: remarcação interna (a mesma vaga do cliente muda de horário) — não avisa o cliente nem a administração de "cancelado". */
  options?: { silent?: boolean }
) {
  const appt = await loadAppointmentContext(appointmentId, companyId);
  if (!appt) throw new Error("Agendamento não encontrado.");

  await prisma.appointment.updateMany({
    where: { id: appointmentId, companyId },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });

  await logAudit({ companyId, userId: byUserId, action: "appointment_cancelled", entityType: "appointment", entityId: appointmentId, appointmentId });

  // Agendamento de uma recorrência: cancelar este dia NÃO cancela a série — só a ocorrência
  // correspondente passa a "cancelada" (senão ela continuaria "confirmada" apontando pra um
  // agendamento cancelado). A série e as demais datas seguem como estão.
  const syncedOccurrences = await prisma.recurringAppointmentOccurrence.updateMany({
    where: { appointmentId, status: "CONFIRMED", recurringAppointment: { companyId } },
    data: { status: "CANCELLED" },
  });
  if (syncedOccurrences.count > 0) {
    await logAudit({ companyId, userId: byUserId, action: "recurring_occurrence_cancelled", entityType: "appointment", entityId: appointmentId, appointmentId });
  }

  if (!options?.silent) {
    await createNotification({
      companyId,
      title: "Agendamento cancelado",
      message: `Agendamento de ${appointmentClientName(appt)} em ${formatDate(appt.appointmentDate)} foi cancelado.`,
      type: "APPOINTMENT_CANCELLED",
      relatedEntityType: "appointment",
      relatedEntityId: appointmentId,
    });
  }

  if (appt.customer && !options?.silent) {
    await sendAppointmentCancellation(companyId, appt.customer.whatsapp, appt.customer.id, {
      customerName: appt.customer.fullName,
      date: formatDate(appt.appointmentDate),
      time: formatTime(appt.startTime),
    });
  }

  // O cancelamento libera uma vaga — verifica na hora se há alguém
  // compatível na lista de espera pra oferecer. Nunca deve derrubar o
  // cancelamento em si: um erro aqui só fica no log, o agendamento já foi
  // cancelado normalmente acima.
  await findAndOfferNextCandidate(companyId, appt.professionalId, appt.appointmentDate).catch((error) => {
    console.error("[waitlist] falha ao processar vaga liberada por cancelamento:", error);
  });

  revalidatePath("/admin/appointments");
  revalidatePath("/portal/[company]", "layout");
}

/**
 * Conclui o atendimento. Vale pra pendente OU confirmado — o agendamento rápido (cliente avulso) nunca
 * é "confirmado" por ninguém, e o cliente que chegou no horário pode ser atendido sem passo extra.
 * Concluído, cancelado e "não compareceu" não voltam a ser concluídos.
 */
export async function completeAppointmentAction(appointmentId: string): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    // "Não compareceu" também pode virar concluído: o cliente apareceu depois e foi atendido.
    const result = await prisma.appointment.updateMany({
      where: { id: appointmentId, companyId: user.companyId, status: { in: ["PENDING", "CONFIRMED", "NO_SHOW"] } },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    if (result.count === 0) {
      // Duplo clique, outra aba ou tela desatualizada: se já estava concluído, está tudo certo — segue para o pagamento.
      const current = await prisma.appointment.findFirst({ where: { id: appointmentId, companyId: user.companyId }, select: { status: true } });
      if (!current) return actionError(new Error("Agendamento não encontrado."));
      if (current.status === "COMPLETED") return actionSuccess();
      return actionError(new Error(current.status === "CANCELLED" ? "Este agendamento foi cancelado." : "Este cliente foi marcado como não compareceu."));
    }
    await logAudit({ companyId: user.companyId, userId: user.id, action: "appointment_completed", entityType: "appointment", entityId: appointmentId, appointmentId });
    revalidatePath("/admin/appointments");
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Volta atrás de "Não compareceu" ou de "Concluído" (sem pagamento): o agendamento volta a ficar
 * confirmado/pendente. Se o horário já foi ocupado por outro cliente nesse meio tempo, avisa em vez de duplicar.
 */
export async function reopenAppointmentAction(appointmentId: string): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    const appt = await prisma.appointment.findFirst({
      where: { id: appointmentId, companyId: user.companyId },
      include: { payments: { select: { id: true }, take: 1 } },
    });
    if (!appt) return actionError(new Error("Agendamento não encontrado."));
    if (appt.status === "PENDING" || appt.status === "CONFIRMED") return actionSuccess();
    if (appt.status !== "NO_SHOW" && appt.status !== "COMPLETED") {
      return actionError(new Error("Só dá pra voltar atrás de um agendamento com falta ou concluído."));
    }
    if (appt.status === "COMPLETED" && appt.payments.length > 0) {
      return actionError(new Error("Este atendimento já tem pagamento registrado. Corrija o pagamento em vez de reabrir."));
    }
    const conflict = await hasSchedulingConflict({
      professionalId: appt.professionalId,
      startTime: appt.startTime,
      endTime: appt.endTime,
      excludeAppointmentId: appt.id,
      allowOutsideHours: true,
    });
    if (conflict) {
      return actionError(new Error("Esse horário já foi ocupado por outro cliente. Use 'Compareceu' para concluir o atendimento mesmo assim."));
    }
    const target = appt.confirmedAt || appt.clientConfirmedAt ? "CONFIRMED" : "PENDING";
    await prisma.appointment.update({ where: { id: appt.id }, data: { status: target, completedAt: null } });
    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "appointment_reopened",
      entityType: "appointment",
      entityId: appt.id,
      appointmentId: appt.id,
      metadata: { from: appt.status, to: target },
    });
    revalidatePath("/admin/appointments");
    revalidatePath("/portal/[company]", "layout");
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

export async function markNoShowAction(appointmentId: string): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    const result = await prisma.appointment.updateMany({
      where: { id: appointmentId, companyId: user.companyId, status: { in: ["PENDING", "CONFIRMED"] } },
      data: { status: "NO_SHOW" },
    });
    if (result.count === 0) {
      const current = await prisma.appointment.findFirst({ where: { id: appointmentId, companyId: user.companyId }, select: { status: true } });
      if (!current) return actionError(new Error("Agendamento não encontrado."));
      if (current.status === "NO_SHOW") return actionSuccess();
      return actionError(new Error("Só dá pra marcar falta em um agendamento pendente ou confirmado."));
    }
    await logAudit({ companyId: user.companyId, userId: user.id, action: "appointment_no_show", entityType: "appointment", entityId: appointmentId, appointmentId });
    revalidatePath("/admin/appointments");
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}
