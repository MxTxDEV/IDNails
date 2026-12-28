import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";
import { timeOnDate, dateOnly, overlaps, resolveBreak } from "@/lib/availability-helpers";
import { closuresFor } from "@/lib/day-marks";
import { findBlockingMarksOnDay } from "@/lib/day-marks-query";
import { firstGridMinute, hhmmToMin, type CustomerSlotConfig } from "@/lib/customer-slots";

export { timeOnDate, dateOnly, overlaps };

const SLOT_STEP_MINUTES = 15;

/**
 * Janela em que o painel pode marcar "fora do expediente" (mesmo da grade da agenda): das 05h às 22h.
 * Só vale para quem é da manicure (administrador e profissionais) — o portal do cliente continua preso ao
 * expediente, às folgas e aos feriados.
 */
export const OUTSIDE_HOURS_START = "05:00";
export const OUTSIDE_HOURS_END = "22:00";

/** Minutos do dia → "HH:MM" (timeOnDate recebe texto). */
const minutesToHHMMLocal = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED"] as const;

export type TimeSlot = { start: Date; label: string };

/**
 * Subconjunto do client Prisma usado pelas checagens de conflito — aceita
 * tanto o client global quanto o `tx` de dentro de um `$transaction`, pra
 * que o mesmo código sirva de pré-checagem E de re-checagem atômica (ver
 * hasSchedulingConflict). Usado pelo motor de agendamento normal e pelo
 * motor da lista de espera (src/lib/waitlist.ts) — uma única regra de
 * disponibilidade para todo mundo.
 */
type ConflictCheckClient = Pick<
  typeof prisma,
  "appointment" | "professionalBlock" | "waitlistEntry" | "professionalWorkingHour" | "professionalTimeOff" | "professionalBreakOverride" | "professional" | "calendarDayMark"
>;

/** Marcas do dia (feriado/folga/fora de expediente e compromisso que bloqueia) que valem para este profissional: o dia todo fechado e/ou janelas fechadas. */
async function dayClosures(client: ConflictCheckClient, professionalId: string, day: Date) {
  const professional = await client.professional.findUnique({ where: { id: professionalId }, select: { companyId: true } });
  if (!professional) return { wholeDay: null as string | null, windows: [] as { start: number; end: number; reason: string; kind: string }[] };
  const marks = await findBlockingMarksOnDay(client, professional.companyId, professionalId, day);
  return closuresFor(marks, professionalId);
}

/**
 * Calcula os horários disponíveis de um profissional em uma data, considerando:
 * horário de trabalho, intervalo de almoço, folgas/férias (dia inteiro),
 * bloqueios pontuais (ProfessionalBlock, janela específica do dia), agendamentos
 * existentes (ativos), reservas temporárias (HOLD) ativas da lista de
 * espera e a duração total dos serviços selecionados.
 */
export async function getAvailableSlots(params: {
  professionalId: string;
  date: Date;
  totalDurationMinutes: number;
  /** Equipe: oferece qualquer dia — fora do expediente, intervalo, folga, férias e feriado (só não passa por cima de bloqueio nem de outro cliente). */
  allowOutsideHours?: boolean;
  /**
   * Portal do cliente: em vez de todos os horários de 15 em 15 min (o que a equipe vê), só a grade escolhida
   * pela manicure ("a cada N minutos", contada de uma hora de início). Nunca vale junto de `allowOutsideHours`.
   */
  customerGrid?: CustomerSlotConfig;
}): Promise<TimeSlot[]> {
  const day = dateOnly(params.date);
  const weekday = day.getUTCDay();
  const outside = params.allowOutsideHours === true;

  const scheduledHour = await prisma.professionalWorkingHour.findUnique({
    where: { professionalId_weekday: { professionalId: params.professionalId, weekday } },
  });
  if (!scheduledHour && !outside) return [];
  // Fora do expediente: a janela é a ampla (05h–22h) e o intervalo de almoço não conta.
  const workingHour = outside
    ? { startTime: OUTSIDE_HOURS_START, endTime: OUTSIDE_HOURS_END, breakStart: null, breakEnd: null }
    : scheduledHour!;
  const timeOffs = await prisma.professionalTimeOff.findMany({
    where: {
      professionalId: params.professionalId,
      startDate: { lte: day },
      endDate: { gte: day },
    },
  });
  if (timeOffs.length > 0 && !outside) return [];

  // Feriado / folga / fora de expediente marcado na agenda: o dia inteiro fechado, ou só uma janela.
  const marked = outside ? { wholeDay: null, windows: [] as { start: number; end: number; reason: string; kind: string }[] } : await dayClosures(prisma, params.professionalId, day);
  if (marked.wholeDay) return [];

  const dayStart = timeOnDate(day, workingHour.startTime);
  const dayEnd = timeOnDate(day, workingHour.endTime);
  // Intervalo do dia: a exceção daquela data (arrastada no calendário) vence o padrão da semana.
  const breakOverride = await prisma.professionalBreakOverride.findUnique({
    where: { professionalId_date: { professionalId: params.professionalId, date: day } },
  });
  const dayBreak = outside ? null : resolveBreak(workingHour, breakOverride);
  const breakStart = dayBreak ? timeOnDate(day, dayBreak.start) : null;
  const breakEnd = dayBreak ? timeOnDate(day, dayBreak.end) : null;

  // Horários são guardados como relógio de parede em UTC: compara com o relógio da manicure, não o do servidor.
  const now = shopNow();

  const [existingAppointments, blocks, activeHolds] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        professionalId: params.professionalId,
        appointmentDate: day,
        status: { in: [...ACTIVE_STATUSES] },
      },
      select: { startTime: true, endTime: true },
    }),
    // Bloqueio flexível (janela específica do dia) — não é folga, convive
    // com o horário de trabalho normal no mesmo dia.
    prisma.professionalBlock.findMany({
      where: { professionalId: params.professionalId, date: day },
      select: { startTime: true, endTime: true },
    }),
    // HOLD da lista de espera: uma oferta OFFERED com prazo ainda não
    // vencido ocupa o horário do mesmo jeito que um Appointment ativo —
    // ver src/lib/waitlist.ts. holdExpiresAt > now também serve de
    // reconhecimento "ao vivo" de expiração: mesmo antes do cron rodar,
    // uma oferta vencida já para de contar aqui.
    prisma.waitlistEntry.findMany({
      where: { offeredProfessionalId: params.professionalId, status: "OFFERED", holdExpiresAt: { gt: now } },
      select: { offeredStartTime: true, offeredEndTime: true },
    }),
  ]);

  const markedWindows = marked.windows.map((w) => ({ start: timeOnDate(day, minutesToHHMMLocal(w.start)), end: timeOnDate(day, minutesToHHMMLocal(w.end)) }));

  const slots: TimeSlot[] = [];
  const durationMs = params.totalDurationMinutes * 60_000;

  // Cliente: segue a grade da manicure (início + intervalo). Equipe: de 15 em 15 min a partir da abertura.
  const grid = outside ? undefined : params.customerGrid;
  const stepMs = (grid ? grid.stepMin : SLOT_STEP_MINUTES) * 60_000;
  const firstCandidate = grid ? new Date(day.getTime() + firstGridMinute(grid, hhmmToMin(workingHour.startTime)) * 60_000) : new Date(dayStart);

  for (
    let candidate = firstCandidate;
    candidate.getTime() + durationMs <= dayEnd.getTime();
    candidate = new Date(candidate.getTime() + stepMs)
  ) {
    const candidateEnd = new Date(candidate.getTime() + durationMs);

    if (candidate < now) continue;

    if (breakStart && breakEnd && overlaps(candidate, candidateEnd, breakStart, breakEnd)) continue;

    if (markedWindows.some((w) => overlaps(candidate, candidateEnd, w.start, w.end))) continue;

    // Duração inteira do serviço tem que caber fora do bloqueio — não só o
    // instante inicial (ex: bloqueio 18:30-20:00 barra um atendimento de 60min
    // que começaria às 18:00, mesmo com 18:00 "livre" isoladamente).
    const blocked = blocks.some((b) => overlaps(candidate, candidateEnd, b.startTime, b.endTime));
    if (blocked) continue;

    const conflicts = existingAppointments.some((appt) =>
      overlaps(candidate, candidateEnd, appt.startTime, appt.endTime)
    );
    if (conflicts) continue;

    const held = activeHolds.some(
      (h) => h.offeredStartTime && h.offeredEndTime && overlaps(candidate, candidateEnd, h.offeredStartTime, h.offeredEndTime)
    );
    if (held) continue;

    slots.push({
      start: candidate,
      label: candidate.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }),
    });
  }

  return slots;
}

/**
 * Reverifica se um intervalo [startTime, endTime) está livre pra um
 * profissional — considerando bloqueios, agendamentos ativos e HOLDs ativos da
 * lista de espera. Usado tanto na pré-checagem quanto dentro da transação
 * Serializable de criação (passando `tx` em `client`), e também pelo motor
 * da lista de espera ao tentar oferecer/confirmar uma vaga — mesma regra
 * de disponibilidade em todos os pontos de escrita do sistema.
 */
export async function hasSchedulingConflict(
  params: {
    professionalId: string;
    startTime: Date;
    endTime: Date;
    /** Um ou mais agendamentos a ignorar (a troca de horários ignora os DOIS que estão sendo trocados). */
    excludeAppointmentId?: string | string[];
    excludeWaitlistEntryId?: string;
    /** Equipe: aceita qualquer dia — fora do expediente, intervalo, folga, férias e feriado (mas não bloqueio nem outro cliente). */
    allowOutsideHours?: boolean;
  },
  client: ConflictCheckClient = prisma
): Promise<boolean> {
  const day = dateOnly(params.startTime);
  const excludedAppointmentIds = [params.excludeAppointmentId ?? []].flat();

  // Fora do horário de funcionamento (dia sem expediente cadastrado, ou
  // início/fim do serviço que não cabe inteiro dentro do expediente/almoço)
  // ou dia de folga/férias — mesma regra usada por getAvailableSlots, aqui
  // reaplicada porque este é o único ponto de escrita real (chamado dentro
  // da transação Serializable) e não pode confiar cegamente em o candidato
  // ter vindo do seletor de horários da UI (ex: ocorrências de recorrência,
  // que calculam o horário a partir da regra da série, não do seletor).
  const weekday = day.getUTCDay();
  const outside = params.allowOutsideHours === true;
  const scheduledHour = await client.professionalWorkingHour.findUnique({
    where: { professionalId_weekday: { professionalId: params.professionalId, weekday } },
  });
  if (!scheduledHour && !outside) return true;

  const dayStart = timeOnDate(day, outside ? OUTSIDE_HOURS_START : scheduledHour!.startTime);
  const dayEnd = timeOnDate(day, outside ? OUTSIDE_HOURS_END : scheduledHour!.endTime);
  if (params.startTime < dayStart || params.endTime > dayEnd) return true;

  const breakOverride = outside
    ? null
    : await client.professionalBreakOverride.findUnique({
        where: { professionalId_date: { professionalId: params.professionalId, date: day } },
      });
  const dayBreak = scheduledHour && !outside ? resolveBreak(scheduledHour, breakOverride) : null;
  if (dayBreak) {
    const breakStart = timeOnDate(day, dayBreak.start);
    const breakEnd = timeOnDate(day, dayBreak.end);
    if (overlaps(params.startTime, params.endTime, breakStart, breakEnd)) return true;
  }

  // Folga/férias do profissional e feriado/folga/fora de expediente marcados na agenda: a equipe passa por cima.
  if (!outside) {
    const timeOff = await client.professionalTimeOff.findFirst({
      where: { professionalId: params.professionalId, startDate: { lte: day }, endDate: { gte: day } },
    });
    if (timeOff) return true;
  }

  const marked = outside ? { wholeDay: null, windows: [] as { start: number; end: number }[] } : await dayClosures(client, params.professionalId, day);
  if (marked.wholeDay) return true;
  for (const window of marked.windows) {
    if (overlaps(params.startTime, params.endTime, timeOnDate(day, minutesToHHMMLocal(window.start)), timeOnDate(day, minutesToHHMMLocal(window.end)))) return true;
  }

  const blocking = await client.professionalBlock.findFirst({
    where: {
      professionalId: params.professionalId,
      date: day,
      startTime: { lt: params.endTime },
      endTime: { gt: params.startTime },
    },
  });
  if (blocking) return true;

  const conflictingAppointment = await client.appointment.findFirst({
    where: {
      professionalId: params.professionalId,
      appointmentDate: day,
      status: { in: [...ACTIVE_STATUSES] },
      id: excludedAppointmentIds.length > 0 ? { notIn: excludedAppointmentIds } : undefined,
      startTime: { lt: params.endTime },
      endTime: { gt: params.startTime },
    },
  });
  if (conflictingAppointment) return true;

  const conflictingHold = await client.waitlistEntry.findFirst({
    where: {
      offeredProfessionalId: params.professionalId,
      status: "OFFERED",
      holdExpiresAt: { gt: new Date() },
      id: params.excludeWaitlistEntryId ? { not: params.excludeWaitlistEntryId } : undefined,
      offeredStartTime: { lt: params.endTime },
      offeredEndTime: { gt: params.startTime },
    },
  });
  return !!conflictingHold;
}
