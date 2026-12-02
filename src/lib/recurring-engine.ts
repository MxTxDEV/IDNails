import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Professional, Customer, RecurringAppointment, RecurringAppointmentOccurrence, Service } from "@prisma/client";
import { dateOnly, timeOnDate } from "@/lib/availability";
import { resolveBreak } from "@/lib/availability-helpers";
import { closuresFor } from "@/lib/day-marks";
import { generateOccurrenceDates, firstIndexAfter, MAX_SERIES_DATES, RECURRING_GENERATION_HORIZON_MONTHS, describeSeries } from "@/lib/recurring-helpers";
import { createAppointmentCore, cancelAppointmentCore } from "@/actions/appointments";
import { joinWaitlistCore, cancelWaitlistEntryCore } from "@/actions/waitlist";
import { createNotification } from "@/lib/notifications";
import { sendRecurringRequestAlertToShop, sendRecurringApproved, sendRecurringRejected, sendRecurringCancelled } from "@/lib/whatsapp";
import { logAudit } from "@/lib/audit";
import { notifyAppointmentScheduledByShop, notifyRecurringScheduledByShop } from "@/lib/shop-booking-notices";
import { formatDate, formatTime } from "@/lib/utils";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

type SeriesWithRelations = RecurringAppointment & { customer: Customer; professional: Professional; service: Service };

function occurrenceWindow(date: Date, startTimeHHMM: string, durationMinutes: number) {
  const scheduledDate = dateOnly(date);
  const scheduledStartTime = timeOnDate(scheduledDate, startTimeHHMM);
  const scheduledEndTime = new Date(scheduledStartTime.getTime() + durationMinutes * 60_000);
  return { scheduledDate, scheduledStartTime, scheduledEndTime };
}

// ---------------------------------------------------------------------------
// Prévia (só leitura) — tela de análise do profissional (Regra 16/17/18)
// ---------------------------------------------------------------------------

export type OccurrencePreviewStatus =
  | "AVAILABLE"
  | "APPOINTMENT_CONFLICT"
  | "BLOCKED"
  | "HOLD_CONFLICT"
  | "OUTSIDE_WORKING_HOURS";

/**
 * Checa a disponibilidade de UMA janela [start,end) sem escrever nada —
 * usada só pra prévia. Reaproveita as mesmas fontes de indisponibilidade de
 * hasSchedulingConflict (horário de funcionamento/folga, bloqueio,
 * agendamento, HOLD), mas discrimina QUAL delas bateu pra render os ícones
 * ✓/⚠/🔒 do pedido (Regra 16). A decisão que realmente vale (Regra 19: "a
 * validação da tela anterior NÃO deve ser considerada suficiente") sempre
 * roda de novo, do zero, em materializeOccurrence (via createAppointmentCore
 * → hasSchedulingConflict).
 */
export async function previewOccurrenceAvailability(professionalId: string, startTime: Date, endTime: Date): Promise<OccurrencePreviewStatus> {
  const day = dateOnly(startTime);
  const weekday = day.getUTCDay();

  const workingHour = await prisma.professionalWorkingHour.findUnique({
    where: { professionalId_weekday: { professionalId, weekday } },
  });
  if (!workingHour) return "OUTSIDE_WORKING_HOURS";

  const dayStart = timeOnDate(day, workingHour.startTime);
  const dayEnd = timeOnDate(day, workingHour.endTime);
  const breakOverride = await prisma.professionalBreakOverride.findUnique({ where: { professionalId_date: { professionalId, date: day } } });
  const dayBreak = resolveBreak(workingHour, breakOverride);
  const withinBreak = dayBreak
    ? startTime < timeOnDate(day, dayBreak.end) && endTime > timeOnDate(day, dayBreak.start)
    : false;
  if (startTime < dayStart || endTime > dayEnd || withinBreak) return "OUTSIDE_WORKING_HOURS";

  const timeOff = await prisma.professionalTimeOff.findFirst({
    where: { professionalId, startDate: { lte: day }, endDate: { gte: day } },
  });
  if (timeOff) return "OUTSIDE_WORKING_HOURS";

  // Feriado / folga / fora de expediente marcado na agenda: dia fechado = fora do expediente; janela = bloqueio.
  const professionalRow = await prisma.professional.findUnique({ where: { id: professionalId }, select: { companyId: true } });
  if (professionalRow) {
    const marks = await prisma.calendarDayMark.findMany({
      where: { companyId: professionalRow.companyId, date: day, OR: [{ professionalId: null }, { professionalId }] },
    });
    const closures = closuresFor(marks, professionalId);
    if (closures.wholeDay) return "OUTSIDE_WORKING_HOURS";
    const startMin = startTime.getUTCHours() * 60 + startTime.getUTCMinutes();
    const endMin = endTime.getUTCHours() * 60 + endTime.getUTCMinutes() || 24 * 60;
    if (closures.windows.some((w) => startMin < w.end && endMin > w.start)) return "BLOCKED";
  }

  const blocking = await prisma.professionalBlock.findFirst({
    where: { professionalId, date: day, startTime: { lt: endTime }, endTime: { gt: startTime } },
  });
  if (blocking) return "BLOCKED";

  const conflictingAppointment = await prisma.appointment.findFirst({
    where: {
      professionalId,
      appointmentDate: day,
      status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
      startTime: { lt: endTime },
      endTime: { gt: startTime },
    },
  });
  if (conflictingAppointment) return "APPOINTMENT_CONFLICT";

  const conflictingHold = await prisma.waitlistEntry.findFirst({
    where: {
      offeredProfessionalId: professionalId,
      status: "OFFERED",
      holdExpiresAt: { gt: new Date() },
      offeredStartTime: { lt: endTime },
      offeredEndTime: { gt: startTime },
    },
  });
  if (conflictingHold) return "HOLD_CONFLICT";

  return "AVAILABLE";
}

/** Prévia de todas as ocorrências PENDING de uma série — usada pela tela de análise (Regra 16). */
export async function previewSeriesOccurrences(recurringAppointmentId: string, companyId: string) {
  const occurrences = await prisma.recurringAppointmentOccurrence.findMany({
    where: { recurringAppointmentId, recurringAppointment: { companyId }, status: "PENDING" },
    orderBy: { occurrenceNumber: "asc" },
  });
  const series = await prisma.recurringAppointment.findFirst({ where: { id: recurringAppointmentId, companyId } });
  if (!series) return [];

  const previews = [];
  for (const occ of occurrences) {
    const status = await previewOccurrenceAvailability(series.professionalId, occ.scheduledStartTime, occ.scheduledEndTime);
    previews.push({ occurrence: occ, previewStatus: status });
  }
  return previews;
}

// ---------------------------------------------------------------------------
// Materialização de uma ocorrência (aprovar / geração progressiva / retomar)
// ---------------------------------------------------------------------------

type MaterializeResult = "CONFIRMED" | "CONFLICT" | "WAITING_LIST";

/**
 * Tenta transformar UMA ocorrência PENDING num Appointment de verdade,
 * reaproveitando createAppointmentCore (Regra 25 — mesmo fluxo normal,
 * transação Serializable própria já embutida nele, sem duplicar). Se
 * indisponível, opcionalmente entra na lista de espera JÁ EXISTENTE
 * (Regra 21) em vez de qualquer implementação paralela. Nunca falha
 * silenciosamente — toda ocorrência sai daqui com um status definitivo e
 * um motivo registrado quando aplicável (Regra 17/36).
 */
async function materializeOccurrence(
  occurrence: RecurringAppointmentOccurrence,
  series: SeriesWithRelations,
  enrollConflictsInWaitlist: boolean,
  /** Quem manda é a equipe (série criada por ela, ou edição feita por ela): vale mesmo em feriado, folga ou fora do expediente. */
  staffOverride = false,
  /** false = não avisa a administração a cada conflito (quem chama manda um aviso só, resumido). */
  notifyConflict = true
): Promise<MaterializeResult> {
  const created = await createAppointmentCore(
    {
      customerId: series.customerId,
      professionalId: series.professionalId,
      serviceIds: [series.serviceId],
      startTimeIso: occurrence.scheduledStartTime.toISOString(),
    },
    series.companyId,
    // quiet: cada data de uma recorrência NÃO gera um aviso de "novo agendamento" (eram dezenas de avisos iguais).
    { allowOutsideHours: staffOverride, quiet: true }
  );

  if (created.ok) {
    await prisma.recurringAppointmentOccurrence.update({
      where: { id: occurrence.id },
      data: { status: "CONFIRMED", appointmentId: created.data!.id, conflictReason: null },
    });
    await logAudit({
      companyId: series.companyId,
      action: "recurring_occurrence_confirmed",
      entityType: "recurring_appointment_occurrence",
      entityId: occurrence.id,
      appointmentId: created.data!.id,
    });
    return "CONFIRMED";
  }

  const conflictReason = created.error;

  // Não faz sentido entrar na lista de espera de um horário fora do
  // expediente do profissional (dia sem funcionamento, folga/férias) — não há
  // cancelamento algum que algum dia libere essa vaga, então isso só criaria
  // uma entrada morta. Reaproveita a mesma discriminação da prévia (Regra 21
  // só cobre o caso de "vaga ocupada", não "vaga que não existe").
  const previewStatus = await previewOccurrenceAvailability(series.professionalId, occurrence.scheduledStartTime, occurrence.scheduledEndTime);

  if (enrollConflictsInWaitlist && previewStatus !== "OUTSIDE_WORKING_HOURS") {
    const joined = await joinWaitlistCore(
      {
        serviceId: series.serviceId,
        professionalId: series.professionalId,
        date: occurrence.scheduledDate.toISOString().slice(0, 10),
        preferredTime: series.startTime,
        toleranceMinutes: 30,
      },
      series.companyId,
      series.customerId
    );
    if (joined.ok) {
      await prisma.recurringAppointmentOccurrence.update({
        where: { id: occurrence.id },
        data: { status: "WAITING_LIST", waitlistEntryId: joined.data!.id, conflictReason },
      });
      await logAudit({
        companyId: series.companyId,
        action: "recurring_occurrence_conflict",
        entityType: "recurring_appointment_occurrence",
        entityId: occurrence.id,
        metadata: { conflictReason, waitlisted: true },
      });
      return "WAITING_LIST";
    }
  }

  await prisma.recurringAppointmentOccurrence.update({
    where: { id: occurrence.id },
    data: { status: "CONFLICT", conflictReason },
  });
  await logAudit({
    companyId: series.companyId,
    action: "recurring_occurrence_conflict",
    entityType: "recurring_appointment_occurrence",
    entityId: occurrence.id,
    metadata: { conflictReason, waitlisted: false },
  });
  if (notifyConflict) {
    await createNotification({
      companyId: series.companyId,
      title: "⚠️ Conflito em recorrência",
      message: `A ocorrência de ${series.customer.fullName} em ${formatDate(occurrence.scheduledDate)} às ${formatTime(occurrence.scheduledStartTime)} ficou indisponível.`,
      type: "RECURRING_OCCURRENCE_CONFLICT",
      relatedEntityType: "recurring_appointment_occurrence",
      relatedEntityId: occurrence.id,
    });
  }
  return "CONFLICT";
}

// ---------------------------------------------------------------------------
// Criação da série
// ---------------------------------------------------------------------------

export type CreateRecurringParams = {
  companyId: string;
  customerId: string;
  professionalId: string;
  serviceId: string;
  startDate: Date;
  startTime: string;
  frequencyUnit: "DAYS" | "WEEKS" | "MONTHS";
  intervalValue: number;
  endDate?: Date | null;
  occurrencesLimit?: number | null;
  /** Presente = criado por staff em nome do cliente → aprovação implícita (ver nota em createRecurringAppointmentCore). Ausente = solicitado pelo próprio cliente → PENDING_APPROVAL. */
  createdByUserId?: string | null;
  /**
   * Datas já definidas (a tela mostra a prévia, a esmalteria tira as que estão ocupadas ou escolhe à mão).
   * Presente: a recorrência tem exatamente estas datas (em ordem, sem repetir) e `startDate` é ignorada.
   */
  dates?: Date[];
  /** As datas foram escolhidas uma a uma (sem intervalo fixo). */
  manualDates?: boolean;
};

/**
 * Cria a série. Regra fundamental do pedido: pedido de CLIENTE nasce
 * PENDING_APPROVAL, nunca ativa ocorrências imediatamente. Quando é o
 * próprio ADMIN/PROFESSIONAL que cria (ex: organizando a agenda de um cliente no
 * balcão), a aprovação já é implícita — é a mesma pessoa que teria que
 * aprovar depois, então nasce ACTIVE direto e as ocorrências já passam
 * pela validação normal. Essa distinção não está explícita letra-por-letra
 * no pedido, mas evita um loop de "criar → aprovar a própria criação" sem
 * sentido; documentado aqui e no relatório final.
 */
export async function createRecurringAppointmentCore(params: CreateRecurringParams): Promise<ActionResult<{ id: string }>> {
  try {
    const [customer, professional, service] = await Promise.all([
      prisma.customer.findFirst({ where: { id: params.customerId, companyId: params.companyId } }),
      prisma.professional.findFirst({ where: { id: params.professionalId, companyId: params.companyId, active: true } }),
      prisma.service.findFirst({ where: { id: params.serviceId, companyId: params.companyId, active: true } }),
    ]);
    if (!customer) return actionError(new Error("Cliente não encontrado."));
    if (!professional) return actionError(new Error("Profissional indisponível."));
    if (!service) return actionError(new Error("Serviço indisponível."));

    // Datas já definidas (prévia da tela / escolha manual): a série tem exatamente elas; a 1ª é o início.
    const explicitDates = params.dates && params.dates.length > 0 ? [...params.dates].map((d) => dateOnly(d)).sort((a, b) => a.getTime() - b.getTime()) : null;
    if (explicitDates && explicitDates.length > MAX_SERIES_DATES) return actionError(new Error(`No máximo ${MAX_SERIES_DATES} datas por recorrência.`));
    const startDate = explicitDates ? explicitDates[0] : dateOnly(params.startDate);
    if (startDate.getTime() < dateOnly(shopNow()).getTime()) {
      return actionError(new Error("A data de início não pode estar no passado."));
    }
    // Começa hoje, mas num horário que já passou: a 1ª ocorrência viraria um "conflito" falso.
    if (startDate.getTime() === dateOnly(shopNow()).getTime()) {
      const firstStart = timeOnDate(startDate, params.startTime);
      if (firstStart.getTime() < shopNow().getTime() - 60_000) {
        return actionError(new Error("O horário de início já passou hoje. Escolha um horário mais tarde ou comece em outro dia."));
      }
    }

    const isStaffCreated = !!params.createdByUserId;
    const status = isStaffCreated ? "ACTIVE" : "PENDING_APPROVAL";

    const series = await prisma.recurringAppointment.create({
      data: {
        companyId: params.companyId,
        customerId: params.customerId,
        professionalId: params.professionalId,
        serviceId: params.serviceId,
        startDate,
        startTime: params.startTime,
        frequencyUnit: params.frequencyUnit,
        intervalValue: params.intervalValue,
        manualDates: params.manualDates === true,
        // Com a lista de datas a série é FINITA: acaba na última data (nada de geração sem fim).
        endDate: explicitDates ? explicitDates[explicitDates.length - 1] : params.endDate ? dateOnly(params.endDate) : null,
        occurrencesLimit: explicitDates ? explicitDates.length : (params.occurrencesLimit ?? null),
        status,
        createdByUserId: params.createdByUserId ?? null,
        ...(isStaffCreated ? { approvedByUserId: params.createdByUserId, approvedAt: new Date() } : {}),
      },
    });

    const isOpenEnded = !series.occurrencesLimit && !series.endDate;
    const horizonDate = isOpenEnded ? addMonthsForHorizon(startDate) : null;

    const dates = explicitDates
      ? explicitDates.map((date, occurrenceIndex) => ({ occurrenceIndex, date }))
      : generateOccurrenceDates({
          startDate,
          frequencyUnit: series.frequencyUnit,
          intervalValue: series.intervalValue,
          endDate: series.endDate,
          occurrencesLimit: series.occurrencesLimit,
          horizonDate,
        });

    await createOccurrenceRows(series, dates, service.durationMinutes);

    if (isOpenEnded && dates.length > 0) {
      await prisma.recurringAppointment.update({
        where: { id: series.id },
        data: { generatedUntil: dates[dates.length - 1].date },
      });
    }

    await logAudit({
      companyId: params.companyId,
      userId: params.createdByUserId ?? null,
      action: "recurring_appointment_created",
      entityType: "recurring_appointment",
      entityId: series.id,
      metadata: {
        customerId: params.customerId,
        professionalId: params.professionalId,
        serviceId: params.serviceId,
        frequencyUnit: params.frequencyUnit,
        intervalValue: params.intervalValue,
        occurrenceCount: dates.length,
        status,
      },
    });

    if (isStaffCreated) {
      // Já aprovada — materializa as ocorrências geradas na hora, mesma
      // lógica da aprovação manual (nenhum sistema paralelo).
      const fullSeries = { ...series, customer, professional, service };
      const pending = await prisma.recurringAppointmentOccurrence.findMany({
        where: { recurringAppointmentId: series.id, status: "PENDING" },
        orderBy: { occurrenceNumber: "asc" },
      });
      for (const occ of pending) {
        // Conflito NÃO entra sozinho na lista de espera do cliente: ele nunca pediu isso (e receberia ofertas de vaga).
        await materializeOccurrence(occ, fullSeries, false, isStaffCreated);
      }
      // Marcou o horário e a recorrência de uma vez: o cliente recebe UMA mensagem na hora com as datas.
      await notifyRecurringScheduledByShop(series.id, params.companyId).catch((error) => {
        console.error("[whatsapp] falha ao avisar o cliente da recorrência agendada pela esmalteria:", error);
      });
    } else {
      await createNotification({
        companyId: params.companyId,
        title: "🔁 Nova solicitação de recorrência",
        message: `${customer.fullName} solicitou recorrência de ${service.name} com ${professional.name} — ${describeSeries(series)}.`,
        type: "RECURRING_REQUEST",
        relatedEntityType: "recurring_appointment",
        relatedEntityId: series.id,
      });
      await sendRecurringRequestAlertToShop(params.companyId, {
        customerName: customer.fullName,
        serviceName: service.name,
        professionalName: professional.name,
        time: params.startTime,
        frequencyLabel: describeSeries(series),
        startDate: formatDate(startDate),
        occurrencesLabel: series.occurrencesLimit
          ? `Quantidade: ${series.occurrencesLimit} ocorrências`
          : series.endDate
            ? `Até: ${formatDate(series.endDate)}`
            : "Sem data final",
      });
    }

    return actionSuccess({ id: series.id });
  } catch (error) {
    return actionError(error);
  }
}

function addMonthsForHorizon(from: Date): Date {
  const d = new Date(from.getTime());
  d.setUTCMonth(d.getUTCMonth() + RECURRING_GENERATION_HORIZON_MONTHS);
  return d;
}

async function createOccurrenceRows(series: RecurringAppointment, dates: { occurrenceIndex: number; date: Date }[], durationMinutes: number) {
  for (const { occurrenceIndex, date } of dates) {
    const window = occurrenceWindow(date, series.startTime, durationMinutes);
    await prisma.recurringAppointmentOccurrence.create({
      data: {
        recurringAppointmentId: series.id,
        occurrenceNumber: occurrenceIndex + 1,
        scheduledDate: window.scheduledDate,
        scheduledStartTime: window.scheduledStartTime,
        scheduledEndTime: window.scheduledEndTime,
        status: "PENDING",
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Aprovação / rejeição (Regra 19/20/26/27/50)
// ---------------------------------------------------------------------------

export async function approveRecurringAppointmentCore(params: {
  recurringAppointmentId: string;
  companyId: string;
  approvedByUserId: string;
  /** Ausente = tenta TODAS as ocorrências PENDING ("aprovar tudo"). Presente = tenta só essas; as demais PENDING viram CONFLICT como não incluídas nesta aprovação ("aprovar disponíveis" — Regra 20). */
  occurrenceIds?: string[] | null;
  enrollConflictsInWaitlist: boolean;
}): Promise<ActionResult<{ confirmedCount: number; conflictCount: number; waitingListCount: number }>> {
  try {
    // Regra 19 passos 1-3: busca de novo, nunca confia na tela anterior.
    const series = await prisma.recurringAppointment.findFirst({
      where: { id: params.recurringAppointmentId, companyId: params.companyId },
      include: { customer: true, professional: true, service: true },
    });
    if (!series) return actionError(new Error("Recorrência não encontrada."));
    if (series.status !== "PENDING_APPROVAL") {
      return actionError(new Error("Esta recorrência já foi processada."));
    }
    if (!series.professional.active) return actionError(new Error("Profissional indisponível."));
    if (!series.service.active) return actionError(new Error("Serviço indisponível."));

    // CAS: reivindica a aprovação antes de tocar em qualquer ocorrência —
    // protege contra duas aprovações concorrentes da mesma série (Regra 26/50).
    const claimed = await prisma.recurringAppointment.updateMany({
      where: { id: series.id, status: "PENDING_APPROVAL" },
      data: { status: "ACTIVE", approvedByUserId: params.approvedByUserId, approvedAt: new Date() },
    });
    if (claimed.count === 0) return actionError(new Error("Esta recorrência acabou de ser processada por outra ação."));

    const allPending = await prisma.recurringAppointmentOccurrence.findMany({
      where: { recurringAppointmentId: series.id, status: "PENDING" },
      orderBy: { occurrenceNumber: "asc" },
    });

    const toAttempt = params.occurrenceIds ? allPending.filter((o) => params.occurrenceIds!.includes(o.id)) : allPending;
    const toSkip = params.occurrenceIds ? allPending.filter((o) => !params.occurrenceIds!.includes(o.id)) : [];

    let confirmedCount = 0;
    let conflictCount = 0;
    let waitingListCount = 0;

    for (const occ of toAttempt) {
      const result = await materializeOccurrence(occ, series, params.enrollConflictsInWaitlist);
      if (result === "CONFIRMED") confirmedCount++;
      else if (result === "WAITING_LIST") waitingListCount++;
      else conflictCount++;
    }

    for (const occ of toSkip) {
      await prisma.recurringAppointmentOccurrence.update({
        where: { id: occ.id },
        data: { status: "CONFLICT", conflictReason: "Não incluído nesta aprovação." },
      });
      conflictCount++;
    }

    await logAudit({
      companyId: params.companyId,
      userId: params.approvedByUserId,
      action: "recurring_appointment_approved",
      entityType: "recurring_appointment",
      entityId: series.id,
      metadata: { confirmedCount, conflictCount, waitingListCount, partial: !!params.occurrenceIds },
    });

    await createNotification({
      companyId: params.companyId,
      title: "Recorrência aprovada",
      message: `Recorrência de ${series.customer.fullName} aprovada: ${confirmedCount} confirmado(s), ${conflictCount + waitingListCount} indisponível(is).`,
      type: "RECURRING_APPROVED",
      relatedEntityType: "recurring_appointment",
      relatedEntityId: series.id,
    });
    await sendRecurringApproved(params.companyId, series.customer.whatsapp, series.customerId, {
      customerName: series.customer.fullName,
      serviceName: series.service.name,
      professionalName: series.professional.name,
      frequencyLabel: describeSeries(series),
      confirmedCount,
      conflictCount: conflictCount + waitingListCount,
    });

    return actionSuccess({ confirmedCount, conflictCount, waitingListCount });
  } catch (error) {
    return actionError(error);
  }
}

export async function rejectRecurringAppointmentCore(params: {
  recurringAppointmentId: string;
  companyId: string;
  rejectedByUserId: string;
  reason: string;
}): Promise<ActionResult> {
  try {
    const series = await prisma.recurringAppointment.findFirst({
      where: { id: params.recurringAppointmentId, companyId: params.companyId },
      include: { customer: true, service: true },
    });
    if (!series) return actionError(new Error("Recorrência não encontrada."));

    const claimed = await prisma.recurringAppointment.updateMany({
      where: { id: series.id, status: "PENDING_APPROVAL" },
      data: { status: "REJECTED", rejectedAt: new Date(), rejectionReason: params.reason },
    });
    if (claimed.count === 0) return actionError(new Error("Esta recorrência já foi processada."));

    await prisma.recurringAppointmentOccurrence.updateMany({
      where: { recurringAppointmentId: series.id, status: "PENDING" },
      data: { status: "CANCELLED" },
    });

    await logAudit({
      companyId: params.companyId,
      userId: params.rejectedByUserId,
      action: "recurring_appointment_rejected",
      entityType: "recurring_appointment",
      entityId: series.id,
      metadata: { reason: params.reason },
    });

    await createNotification({
      companyId: params.companyId,
      title: "Recorrência recusada",
      message: `Recorrência de ${series.customer.fullName} foi recusada.`,
      type: "RECURRING_REJECTED",
      relatedEntityType: "recurring_appointment",
      relatedEntityId: series.id,
    });
    await sendRecurringRejected(params.companyId, series.customer.whatsapp, series.customerId, {
      customerName: series.customer.fullName,
      serviceName: series.service.name,
      reason: params.reason,
    });

    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

// ---------------------------------------------------------------------------
// Geração progressiva (Regra 28/29) — séries ACTIVE sem fim definido
// ---------------------------------------------------------------------------

/**
 * Roda periodicamente (cron). Só se aplica a séries ACTIVE sem
 * occurrencesLimit/endDate (finitas já foram geradas por completo na
 * criação/aprovação). Estende o horizonte rolante e materializa as novas
 * ocorrências direto — a série já foi aprovada uma vez pelo profissional; isso
 * é o compromisso permanente aceito, não uma nova aprovação por data.
 * Idempotente: a unique constraint (recurringAppointmentId, occurrenceNumber)
 * garante que rodar duas vezes nunca duplica uma ocorrência (Regra 27).
 */
export async function generateProgressiveOccurrences() {
  const openSeries = await prisma.recurringAppointment.findMany({
    where: { status: "ACTIVE", occurrencesLimit: null, endDate: null },
    include: { customer: true, professional: true, service: true },
  });

  let seriesProcessed = 0;
  let occurrencesGenerated = 0;
  let confirmed = 0;
  let conflicts = 0;

  for (const series of openSeries) {
    try {
      const result = await generateProgressiveBatchForSeries(series);
      if (result.generated > 0) seriesProcessed++;
      occurrencesGenerated += result.generated;
      confirmed += result.confirmed;
      conflicts += result.conflicts;
    } catch (error) {
      console.error(`[recurring] falha ao gerar lote progressivo da série ${series.id}:`, error);
    }
  }

  return { seriesChecked: openSeries.length, seriesProcessed, occurrencesGenerated, confirmed, conflicts };
}

/**
 * Cria as linhas de ocorrência para as datas dadas e já tenta agendar cada uma. Pula dias que já passaram e
 * datas que a série já tem (idempotente: rodar duas vezes nunca duplica).
 */
async function createAndMaterializeDates(series: SeriesWithRelations, dates: { date: Date }[], options: { notifyConflict?: boolean } = {}) {
  const today = dateOnly(shopNow());
  // Número da próxima ocorrência: segue o maior já usado (as linhas substitutas de uma edição também contam).
  const maxRow = await prisma.recurringAppointmentOccurrence.aggregate({ where: { recurringAppointmentId: series.id }, _max: { occurrenceNumber: true } });
  let nextNumber = (maxRow._max.occurrenceNumber ?? 0) + 1;

  let generated = 0;
  let confirmed = 0;
  let conflicts = 0;
  for (const { date } of dates) {
    // Dia que já passou (série pausada por muito tempo, agendador que ficou desligado…): não existe marcar horário
    // no passado — pula em silêncio em vez de criar um "conflito" falso e avisar a administração à toa.
    if (date.getTime() < today.getTime()) continue;

    const window = occurrenceWindow(date, series.startTime, series.service.durationMinutes);
    // Esta data já tem linha na série (outra execução ao mesmo tempo, ou uma ocorrência remarcada pra cá)? Não duplica.
    const already = await prisma.recurringAppointmentOccurrence.findFirst({
      where: { recurringAppointmentId: series.id, scheduledDate: window.scheduledDate },
      select: { id: true },
    });
    if (already) continue;

    let occ;
    try {
      occ = await prisma.recurringAppointmentOccurrence.create({
        data: {
          recurringAppointmentId: series.id,
          occurrenceNumber: nextNumber++,
          scheduledDate: window.scheduledDate,
          scheduledStartTime: window.scheduledStartTime,
          scheduledEndTime: window.scheduledEndTime,
          status: "PENDING",
        },
      });
    } catch {
      // Unique constraint (recurringAppointmentId, occurrenceNumber) — outra
      // execução concorrente já gerou esta ocorrência. Idempotente, segue.
      continue;
    }
    generated++;
    // Série criada pela equipe segue valendo nos meses seguintes mesmo em feriado/folga.
    const result = await materializeOccurrence(occ, series, false, Boolean(series.createdByUserId), options.notifyConflict ?? true);
    if (result === "CONFIRMED") confirmed++;
    else conflicts++;
  }

  return { generated, confirmed, conflicts };
}

async function generateProgressiveBatchForSeries(series: SeriesWithRelations) {
  const today = dateOnly(shopNow());
  const horizonDate = addMonthsForHorizon(today);

  // Ponto de partida = a última data da grade já gerada (generatedUntil), NUNCA a contagem de linhas: editar
  // "desta e das próximas" cria linhas substitutas, e contar linhas fazia a geração pular semanas e parar de crescer.
  let cursor = series.generatedUntil;
  if (!cursor) {
    const last = await prisma.recurringAppointmentOccurrence.aggregate({ where: { recurringAppointmentId: series.id }, _max: { scheduledDate: true } });
    cursor = last._max.scheduledDate;
  }
  const startIndex = cursor ? firstIndexAfter(series.startDate, series.frequencyUnit, series.intervalValue, cursor) : 0;

  const dates = generateOccurrenceDates({
    startDate: series.startDate,
    frequencyUnit: series.frequencyUnit,
    intervalValue: series.intervalValue,
    startIndex,
    horizonDate,
  });

  if (dates.length === 0) return { generated: 0, confirmed: 0, conflicts: 0 };

  const { generated, confirmed, conflicts } = await createAndMaterializeDates(series, dates);

  // O cursor avança até a última data da grade processada (inclusive as que já tinham passado e foram puladas).
  await prisma.recurringAppointment.update({
    where: { id: series.id },
    data: { generatedUntil: dates[dates.length - 1].date },
  });

  return { generated, confirmed, conflicts };
}

// ---------------------------------------------------------------------------
// Estender recorrências já cadastradas
// ---------------------------------------------------------------------------

/** Até quando as recorrências já cadastradas foram estendidas (dezembro do ano que vem). */
export const RECURRENCE_EXTENSION_TARGET = "2027-12-31";

export type ExtendSeriesResult = {
  seriesId: string;
  customer: string;
  outcome: "extended" | "skipped";
  reason?: string;
  generated: number;
  confirmed: number;
  conflicts: number;
  lastDate?: string;
};

/**
 * Continua uma recorrência ATIVA com as datas seguintes, seguindo a mesma frequência a partir da última data
 * que ela já tem (6, 20, 4... segue 18, 1...), até `target`. Não cancela nem mexe no que já existe: só acrescenta.
 *  • séries de "datas escolhidas" (manualDates) não têm frequência para continuar: ficam como estão;
 *  • série que já acabou (nenhuma data futura) não é ressuscitada;
 *  • datas que já passaram são puladas e datas ocupadas por outro cliente viram "conflito" visível (como na geração normal);
 *  • o cliente não recebe mensagem por estas datas.
 */
export async function extendRecurringSeriesUntil(seriesId: string, target: Date): Promise<ExtendSeriesResult> {
  const series = await prisma.recurringAppointment.findUnique({ where: { id: seriesId }, include: { customer: true, professional: true, service: true } });
  const base = { seriesId, customer: series?.customer.fullName ?? "?", generated: 0, confirmed: 0, conflicts: 0 };
  if (!series || series.status !== "ACTIVE") return { ...base, outcome: "skipped", reason: "não está ativa" };
  if (series.manualDates) return { ...base, outcome: "skipped", reason: "datas escolhidas à mão" };

  const today = dateOnly(shopNow());
  const isOpenEnded = !series.occurrencesLimit && !series.endDate;
  const [last, future] = await Promise.all([
    prisma.recurringAppointmentOccurrence.aggregate({ where: { recurringAppointmentId: series.id }, _max: { scheduledDate: true } }),
    prisma.recurringAppointmentOccurrence.count({
      where: { recurringAppointmentId: series.id, scheduledDate: { gte: today }, status: { in: ["PENDING", "CONFIRMED", "CONFLICT", "WAITING_LIST"] } },
    }),
  ]);
  if (!isOpenEnded && future === 0) return { ...base, outcome: "skipped", reason: "já terminou" };

  const cursor = last._max.scheduledDate;
  const startIndex = cursor ? firstIndexAfter(series.startDate, series.frequencyUnit, series.intervalValue, cursor) : 0;
  const dates = generateOccurrenceDates({
    startDate: series.startDate,
    frequencyUnit: series.frequencyUnit,
    intervalValue: series.intervalValue,
    startIndex,
    endDate: target,
    maxCount: 400,
  });
  if (dates.length === 0) return { ...base, outcome: "skipped", reason: "já vai até a data" };

  const { generated, confirmed, conflicts } = await createAndMaterializeDates(series, dates, { notifyConflict: false });
  // Um aviso só por recorrência (e não um por data em conflito, que enchia o sino de notificações).
  if (conflicts > 0) {
    await createNotification({
      companyId: series.companyId,
      title: "⚠️ Datas em conflito em recorrência",
      message: `Ao estender a recorrência de ${series.customer.fullName}, ${conflicts} ${conflicts === 1 ? "data ficou" : "datas ficaram"} indisponível(is). Veja em Recorrências.`,
      type: "RECURRING_OCCURRENCE_CONFLICT",
      relatedEntityType: "recurring_appointment",
      relatedEntityId: series.id,
    });
  }

  const lastDate = dates[dates.length - 1];
  await prisma.recurringAppointment.update({
    where: { id: series.id },
    data: isOpenEnded
      ? { generatedUntil: lastDate.date }
      : {
          endDate: lastDate.date,
          ...(series.occurrencesLimit ? { occurrencesLimit: lastDate.occurrenceIndex + 1 } : {}),
        },
  });
  await logAudit({
    companyId: series.companyId,
    action: "recurring_series_extended",
    entityType: "recurring_appointment",
    entityId: series.id,
    metadata: { until: lastDate.date.toISOString().slice(0, 10), generated, confirmed, conflicts },
  });
  return { ...base, outcome: "extended", generated, confirmed, conflicts, lastDate: lastDate.date.toISOString().slice(0, 10) };
}

/**
 * Estende todas as recorrências ativas (de uma empresa ou de todas) até `target`. Idempotente.
 */
export async function extendAllRecurringSeries(options: { target?: string; companyId?: string } = {}) {
  const target = new Date(`${options.target ?? RECURRENCE_EXTENSION_TARGET}T00:00:00.000Z`);
  const list = await prisma.recurringAppointment.findMany({
    where: { status: "ACTIVE", ...(options.companyId ? { companyId: options.companyId } : {}) },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  const results: ExtendSeriesResult[] = [];
  for (const { id } of list) {
    try {
      results.push(await extendRecurringSeriesUntil(id, target));
      // Respira entre as séries: o servidor continua atendendo as telas enquanto isto roda.
      await new Promise((resolve) => setTimeout(resolve, 100));
    } catch (error) {
      console.error(`[recurring] falha ao estender a série ${id}:`, error);
      results.push({ seriesId: id, customer: "?", outcome: "skipped", reason: "erro", generated: 0, confirmed: 0, conflicts: 0 });
    }
  }
  return {
    seriesChecked: list.length,
    extended: results.filter((r) => r.outcome === "extended").length,
    generated: results.reduce((n, r) => n + r.generated, 0),
    confirmed: results.reduce((n, r) => n + r.confirmed, 0),
    conflicts: results.reduce((n, r) => n + r.conflicts, 0),
    results,
  };
}

// ---------------------------------------------------------------------------
// Operações por ocorrência (Regra 30/31/32) — a série continua ativa
// ---------------------------------------------------------------------------

async function loadSeriesWithOccurrence(occurrenceId: string, companyId: string) {
  const occurrence = await prisma.recurringAppointmentOccurrence.findFirst({
    where: { id: occurrenceId, recurringAppointment: { companyId } },
    include: { recurringAppointment: { include: { customer: true, professional: true, service: true } } },
  });
  if (!occurrence) return null;
  const { recurringAppointment: series, ...occ } = occurrence;
  return { occurrence: occ, series };
}

/** Cancela SÓ esta ocorrência — a série e as demais datas continuam intactas (Regra 30). */
export async function cancelOccurrenceCore(params: {
  occurrenceId: string;
  companyId: string;
  actorUserId: string | null;
  actorCustomerId: string | null;
}): Promise<ActionResult> {
  try {
    const loaded = await loadSeriesWithOccurrence(params.occurrenceId, params.companyId);
    if (!loaded) return actionError(new Error("Ocorrência não encontrada."));
    const { occurrence, series } = loaded;
    if (params.actorCustomerId && series.customerId !== params.actorCustomerId) {
      return actionError(new Error("Ocorrência não encontrada."));
    }
    if (occurrence.status === "CANCELLED" || occurrence.status === "SKIPPED") {
      return actionError(new Error("Esta ocorrência já não está mais ativa."));
    }

    if (occurrence.appointmentId) {
      await cancelAppointmentCore(occurrence.appointmentId, params.companyId, params.actorUserId);
    }
    if (occurrence.waitlistEntryId) {
      await cancelWaitlistEntryCore(occurrence.waitlistEntryId, params.companyId, params.actorCustomerId);
    }

    await prisma.recurringAppointmentOccurrence.update({ where: { id: occurrence.id }, data: { status: "CANCELLED" } });
    await logAudit({
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "recurring_occurrence_cancelled",
      entityType: "recurring_appointment_occurrence",
      entityId: occurrence.id,
    });

    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

/** Altera SÓ esta ocorrência para uma nova data/horário — revalida do zero pelo mesmo motor (Regra 31). */
export async function editOccurrenceCore(params: {
  occurrenceId: string;
  companyId: string;
  newDate: Date;
  newStartTime: string;
  actorUserId: string | null;
  actorCustomerId: string | null;
}): Promise<ActionResult<{ status: MaterializeResult }>> {
  try {
    const loaded = await loadSeriesWithOccurrence(params.occurrenceId, params.companyId);
    if (!loaded) return actionError(new Error("Ocorrência não encontrada."));
    const { occurrence, series } = loaded;
    if (params.actorCustomerId && series.customerId !== params.actorCustomerId) {
      return actionError(new Error("Ocorrência não encontrada."));
    }
    if (occurrence.status === "CANCELLED" || occurrence.status === "SKIPPED") {
      return actionError(new Error("Esta ocorrência já não está mais ativa."));
    }

    // Remarcação: o cliente não recebe "horário cancelado" — recebe o aviso do horário novo (abaixo).
    if (occurrence.appointmentId) {
      await cancelAppointmentCore(occurrence.appointmentId, params.companyId, params.actorUserId, { silent: true });
    }
    if (occurrence.waitlistEntryId) {
      await cancelWaitlistEntryCore(occurrence.waitlistEntryId, params.companyId, params.actorCustomerId);
    }

    const window = occurrenceWindow(params.newDate, params.newStartTime, series.service.durationMinutes);
    const updated = await prisma.recurringAppointmentOccurrence.update({
      where: { id: occurrence.id },
      data: {
        scheduledDate: window.scheduledDate,
        scheduledStartTime: window.scheduledStartTime,
        scheduledEndTime: window.scheduledEndTime,
        status: "PENDING",
        appointmentId: null,
        waitlistEntryId: null,
        conflictReason: null,
      },
    });

    const result = await materializeOccurrence(updated, series, false, Boolean(params.actorUserId));
    // A equipe remarcou: avisa o cliente UMA vez, com o novo dia e horário (nunca derruba a edição).
    if (result === "CONFIRMED" && params.actorUserId) {
      const moved = await prisma.recurringAppointmentOccurrence.findUnique({ where: { id: occurrence.id }, select: { appointmentId: true } });
      if (moved?.appointmentId) {
        await notifyAppointmentScheduledByShop(moved.appointmentId, params.companyId).catch((error) => {
          console.error("[whatsapp] falha ao avisar o cliente da remarcação:", error);
        });
      }
    }
    await logAudit({
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "recurring_occurrence_edited",
      entityType: "recurring_appointment_occurrence",
      entityId: occurrence.id,
      metadata: { newDate: window.scheduledDate.toISOString().slice(0, 10), newStartTime: params.newStartTime, result },
    });

    return actionSuccess({ status: result });
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Altera o horário de "esta ocorrência em diante" (Regra 32 — as opções
 * "esta e as próximas" e "todas as futuras" são tratadas de forma
 * equivalente aqui: qualquer ocorrência ainda não confirmada no passado, a
 * partir da referência, entra na regra nova; o pedido não dá um exemplo que
 * distinga as duas de fato, e tratá-las igual evita ambiguidade sem perder
 * nenhuma capacidade pedida — documentado no relatório final). Ocorrências
 * PENDING/CONFLICT/WAITING_LIST viram SKIPPED (substituídas pela edição, não
 * apagadas — preserva o histórico); CONFIRMED são canceladas pelo fluxo
 * normal (libera a vaga, aciona lista de espera) e também viram SKIPPED.
 * Datas continuam as mesmas — só o horário do dia muda daqui pra frente.
 */
export async function editFutureOccurrencesCore(params: {
  recurringAppointmentId: string;
  companyId: string;
  fromOccurrenceId: string;
  newStartTime: string;
  actorUserId: string | null;
}): Promise<ActionResult<{ regenerated: number }>> {
  try {
    const series = await prisma.recurringAppointment.findFirst({
      where: { id: params.recurringAppointmentId, companyId: params.companyId },
      include: { customer: true, professional: true, service: true },
    });
    if (!series) return actionError(new Error("Recorrência não encontrada."));

    const reference = await prisma.recurringAppointmentOccurrence.findFirst({
      where: { id: params.fromOccurrenceId, recurringAppointmentId: series.id },
    });
    if (!reference) return actionError(new Error("Ocorrência de referência não encontrada."));

    const affected = await prisma.recurringAppointmentOccurrence.findMany({
      where: {
        recurringAppointmentId: series.id,
        occurrenceNumber: { gte: reference.occurrenceNumber },
        status: { in: ["PENDING", "CONFLICT", "WAITING_LIST", "CONFIRMED"] },
      },
      orderBy: { occurrenceNumber: "asc" },
    });

    const maxNumberRow = await prisma.recurringAppointmentOccurrence.aggregate({
      where: { recurringAppointmentId: series.id },
      _max: { occurrenceNumber: true },
    });
    let nextNumber = (maxNumberRow._max.occurrenceNumber ?? 0) + 1;

    let regenerated = 0;
    for (const occ of affected) {
      // Remarcação em lote: nada de uma mensagem "cancelado" por data (eram dezenas) — o aviso é um só, no fim.
      if (occ.appointmentId) await cancelAppointmentCore(occ.appointmentId, params.companyId, params.actorUserId, { silent: true });
      if (occ.waitlistEntryId) await cancelWaitlistEntryCore(occ.waitlistEntryId, params.companyId, null);
      await prisma.recurringAppointmentOccurrence.update({ where: { id: occ.id }, data: { status: "SKIPPED" } });

      const window = occurrenceWindow(occ.scheduledDate, params.newStartTime, series.service.durationMinutes);
      const replacement = await prisma.recurringAppointmentOccurrence.create({
        data: {
          recurringAppointmentId: series.id,
          occurrenceNumber: nextNumber++,
          scheduledDate: window.scheduledDate,
          scheduledStartTime: window.scheduledStartTime,
          scheduledEndTime: window.scheduledEndTime,
          status: "PENDING",
        },
      });
      await materializeOccurrence(replacement, series, false, Boolean(params.actorUserId));
      regenerated++;
    }

    await prisma.recurringAppointment.update({ where: { id: series.id }, data: { startTime: params.newStartTime } });
    // O cliente recebe UMA mensagem com as datas e o horário novo (a mesma do "marcou a recorrência"), se a equipe fez a troca.
    if (regenerated > 0 && params.actorUserId) {
      await notifyRecurringScheduledByShop(series.id, params.companyId).catch((error) => {
        console.error("[whatsapp] falha ao avisar o cliente da mudança de horário da recorrência:", error);
      });
    }
    await logAudit({
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "recurring_appointment_future_edited",
      entityType: "recurring_appointment",
      entityId: series.id,
      metadata: { newStartTime: params.newStartTime, fromOccurrenceNumber: reference.occurrenceNumber, regenerated },
    });

    return actionSuccess({ regenerated });
  } catch (error) {
    return actionError(error);
  }
}

// ---------------------------------------------------------------------------
// Pausar / retomar / cancelar a série (Regra 33/34/35)
// ---------------------------------------------------------------------------

export async function pauseRecurringAppointmentCore(params: {
  recurringAppointmentId: string;
  companyId: string;
  actorUserId: string | null;
}): Promise<ActionResult> {
  try {
    const result = await prisma.recurringAppointment.updateMany({
      where: { id: params.recurringAppointmentId, companyId: params.companyId, status: "ACTIVE" },
      data: { status: "PAUSED", pausedAt: new Date() },
    });
    if (result.count === 0) return actionError(new Error("Só é possível pausar uma recorrência ativa."));

    await logAudit({
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "recurring_appointment_paused",
      entityType: "recurring_appointment",
      entityId: params.recurringAppointmentId,
    });
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

/** Retoma: recalcula disponibilidade e gera as próximas ocorrências respeitando bloqueios/HOLDs/agendamentos atuais (Regra 35). */
export async function resumeRecurringAppointmentCore(params: {
  recurringAppointmentId: string;
  companyId: string;
  actorUserId: string | null;
}): Promise<ActionResult> {
  try {
    const result = await prisma.recurringAppointment.updateMany({
      where: { id: params.recurringAppointmentId, companyId: params.companyId, status: "PAUSED" },
      data: { status: "ACTIVE", pausedAt: null },
    });
    if (result.count === 0) return actionError(new Error("Só é possível retomar uma recorrência pausada."));

    const series = await prisma.recurringAppointment.findFirst({
      where: { id: params.recurringAppointmentId },
      include: { customer: true, professional: true, service: true },
    });
    if (series && !series.occurrencesLimit && !series.endDate) {
      await generateProgressiveBatchForSeries(series);
    }

    await logAudit({
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "recurring_appointment_resumed",
      entityType: "recurring_appointment",
      entityId: params.recurringAppointmentId,
    });
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Cancela a série (Regra 33) — nunca cancela agendamentos futuros
 * automaticamente sem essa escolha ser explícita (`alsoCancelFutureAppointments`).
 */
export async function cancelRecurringAppointmentCore(params: {
  recurringAppointmentId: string;
  companyId: string;
  actorUserId: string | null;
  actorCustomerId: string | null;
  alsoCancelFutureAppointments: boolean;
}): Promise<ActionResult<{ appointmentsCancelled: number }>> {
  try {
    const series = await prisma.recurringAppointment.findFirst({
      where: { id: params.recurringAppointmentId, companyId: params.companyId },
      include: { customer: true, occurrences: true, service: true, professional: true },
    });
    if (!series) return actionError(new Error("Recorrência não encontrada."));
    if (params.actorCustomerId && series.customerId !== params.actorCustomerId) {
      return actionError(new Error("Recorrência não encontrada."));
    }
    if (series.status === "CANCELLED") return actionError(new Error("Esta recorrência já está cancelada."));

    const previousStatus = series.status;
    const claimed = await prisma.recurringAppointment.updateMany({
      where: { id: series.id, status: { in: ["PENDING_APPROVAL", "ACTIVE", "PAUSED"] } },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    if (claimed.count === 0) return actionError(new Error("Esta recorrência não pode mais ser cancelada."));

    await prisma.recurringAppointmentOccurrence.updateMany({
      where: { recurringAppointmentId: series.id, status: { in: ["PENDING"] } },
      data: { status: "CANCELLED" },
    });

    const now = shopNow();
    let appointmentsCancelled = 0;
    for (const occ of series.occurrences) {
      if (occ.status === "WAITING_LIST" && occ.waitlistEntryId) {
        await cancelWaitlistEntryCore(occ.waitlistEntryId, params.companyId, null);
        await prisma.recurringAppointmentOccurrence.update({ where: { id: occ.id }, data: { status: "CANCELLED" } });
      }
      if (params.alsoCancelFutureAppointments && occ.status === "CONFIRMED" && occ.appointmentId && occ.scheduledStartTime > now) {
        // Silencioso: o cliente recebe UMA mensagem da recorrência cancelada (abaixo), não uma por horário desmarcado.
        await cancelAppointmentCore(occ.appointmentId, params.companyId, params.actorUserId, { silent: true });
        await prisma.recurringAppointmentOccurrence.update({ where: { id: occ.id }, data: { status: "CANCELLED" } });
        appointmentsCancelled++;
      }
    }

    // Quem cancela é a esmalteria (não o próprio cliente) e a recorrência já estava valendo: avisa o cliente uma vez.
    if (params.actorUserId && !params.actorCustomerId && (previousStatus === "ACTIVE" || previousStatus === "PAUSED")) {
      await sendRecurringCancelled(params.companyId, series.customer.whatsapp, series.customerId, {
        customerName: series.customer.fullName,
        serviceName: series.service.name,
        professionalName: series.professional.name,
        cancelledCount: appointmentsCancelled,
      }).catch((error) => {
        console.error("[whatsapp] falha ao avisar o cliente do cancelamento da recorrência:", error);
      });
    }

    await logAudit({
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "recurring_appointment_cancelled",
      entityType: "recurring_appointment",
      entityId: series.id,
      metadata: { alsoCancelFutureAppointments: params.alsoCancelFutureAppointments, appointmentsCancelled },
    });

    return actionSuccess({ appointmentsCancelled });
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Exclui de vez uma recorrência já CANCELADA (lixeira da lista) — ela some da
 * lista junto com as ocorrências. Só vale pra série cancelada: uma série viva
 * precisa ser cancelada antes, que é onde se escolhe o que fazer com os
 * agendamentos futuros. Os agendamentos já criados na agenda (inclusive o
 * histórico de atendimentos) NÃO são tocados — só perdem o vínculo com a série.
 */
export async function deleteRecurringAppointmentCore(params: {
  recurringAppointmentId: string;
  companyId: string;
  actorUserId: string | null;
}): Promise<ActionResult> {
  try {
    const series = await prisma.recurringAppointment.findFirst({
      where: { id: params.recurringAppointmentId, companyId: params.companyId },
      include: { customer: { select: { fullName: true } } },
    });
    if (!series) return actionError(new Error("Recorrência não encontrada."));
    if (series.status !== "CANCELLED") {
      return actionError(new Error("Só é possível excluir uma recorrência que já foi cancelada."));
    }

    // Garante que a exclusão só pega a série ainda cancelada (corrida com "retomar"/outro admin).
    const deleted = await prisma.recurringAppointment.deleteMany({
      where: { id: series.id, companyId: params.companyId, status: "CANCELLED" },
    });
    if (deleted.count === 0) return actionError(new Error("Esta recorrência não pode mais ser excluída."));

    await logAudit({
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "recurring_appointment_deleted",
      entityType: "recurring_appointment",
      entityId: series.id,
      metadata: { customer: series.customer.fullName },
    });

    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}
