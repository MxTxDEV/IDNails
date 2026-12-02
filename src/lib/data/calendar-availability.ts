import "server-only";
import { prisma } from "@/lib/prisma";
import { resolveBreak } from "@/lib/availability-helpers";
import { closuresFor } from "@/lib/day-marks";
import { buildClosedSegments, hhmmToMinutes, subtractIntervals, type ClosedSegment, type Interval } from "@/lib/quick-slots";

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED"] as const;

function minutesOfDay(d: Date) {
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function isoDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

export type DayAvailability = {
  /** Janelas em que dá pra agendar (expediente − almoço − folga − bloqueios − agendamentos − HOLDs). */
  open: Interval[];
  /** Trechos em que o profissional não atende (fora do expediente, almoço, folga, bloqueio) — o calendário tranca. */
  closed: ClosedSegment[];
  /** Expediente do dia (null = não atende / folga). */
  working: Interval | null;
  /** Intervalo (almoço) efetivo do dia, já considerando a exceção arrastada no calendário. */
  breakWindow: Interval | null;
  /** O intervalo veio de uma exceção só desse dia (e não do padrão semanal). */
  breakIsOverride: boolean;
  /** Agendamentos e HOLDs do dia — o intervalo não pode ser arrastado por cima deles. */
  busy: Interval[];
};

/**
 * Janelas livres (em minutos do dia) de cada profissional em cada dia do período,
 * pra desenhar os botões de agendamento rápido no calendário. Mesmas fontes de
 * indisponibilidade de getAvailableSlots/hasSchedulingConflict: expediente,
 * almoço, folga/férias, bloqueios pontuais, agendamentos ativos e HOLDs. Só
 * orienta a UI — a decisão que vale continua sendo a do motor ao criar.
 *
 * Chave do mapa: `${professionalId}|${YYYY-MM-DD}`. Uma consulta por fonte pro
 * período inteiro (nada de consulta por dia/profissional).
 */
export async function getOpenIntervals(
  companyId: string,
  professionalIds: string[],
  from: Date,
  to: Date
): Promise<Map<string, DayAvailability>> {
  const result = new Map<string, DayAvailability>();
  if (professionalIds.length === 0) return result;

  const [workingHours, timeOffs, blocks, appointments, holds, breakOverrides, dayMarks] = await Promise.all([
    prisma.professionalWorkingHour.findMany({ where: { professionalId: { in: professionalIds }, professional: { companyId } } }),
    prisma.professionalTimeOff.findMany({
      where: { professionalId: { in: professionalIds }, professional: { companyId }, startDate: { lt: to }, endDate: { gte: from } },
    }),
    prisma.professionalBlock.findMany({ where: { companyId, professionalId: { in: professionalIds }, date: { gte: from, lt: to } } }),
    prisma.appointment.findMany({
      where: { companyId, professionalId: { in: professionalIds }, appointmentDate: { gte: from, lt: to }, status: { in: [...ACTIVE_STATUSES] } },
      select: { professionalId: true, appointmentDate: true, startTime: true, endTime: true },
    }),
    prisma.waitlistEntry.findMany({
      where: {
        companyId,
        offeredProfessionalId: { in: professionalIds },
        status: "OFFERED",
        holdExpiresAt: { gt: new Date() },
        offeredStartTime: { gte: from, lt: to },
      },
      select: { offeredProfessionalId: true, offeredStartTime: true, offeredEndTime: true },
    }),
    prisma.professionalBreakOverride.findMany({ where: { professionalId: { in: professionalIds }, date: { gte: from, lt: to } } }),
    // Feriado / folga / fora de expediente marcados (da esmalteria toda ou de algum desses profissionais).
    prisma.calendarDayMark.findMany({
      where: { companyId, date: { gte: from, lt: to }, OR: [{ professionalId: null }, { professionalId: { in: professionalIds } }] },
    }),
  ]);
  const marksByDay = new Map<string, typeof dayMarks>();
  for (const mark of dayMarks) {
    const key = isoDay(mark.date);
    marksByDay.set(key, [...(marksByDay.get(key) ?? []), mark]);
  }
  const overrideByKey = new Map(breakOverrides.map((o) => [`${o.professionalId}|${isoDay(o.date)}`, o]));

  const blocksByKey = new Map<string, (Interval & { reason: string | null })[]>();
  for (const b of blocks) {
    const key = `${b.professionalId}|${isoDay(b.date)}`;
    const endMinute = minutesOfDay(b.endTime);
    const list = blocksByKey.get(key) ?? [];
    list.push({ start: minutesOfDay(b.startTime), end: endMinute === 0 ? 24 * 60 : endMinute, reason: b.reason });
    blocksByKey.set(key, list);
  }

  const busyByKey = new Map<string, Interval[]>();
  const addBusy = (professionalId: string, day: string, start: Date, end: Date) => {
    const key = `${professionalId}|${day}`;
    const list = busyByKey.get(key) ?? [];
    const endMinute = minutesOfDay(end);
    list.push({ start: minutesOfDay(start), end: endMinute === 0 ? 24 * 60 : endMinute });
    busyByKey.set(key, list);
  };
  for (const a of appointments) addBusy(a.professionalId, isoDay(a.appointmentDate), a.startTime, a.endTime);
  for (const h of holds) {
    if (h.offeredProfessionalId && h.offeredStartTime && h.offeredEndTime) {
      addBusy(h.offeredProfessionalId, isoDay(h.offeredStartTime), h.offeredStartTime, h.offeredEndTime);
    }
  }

  const hoursByProfessionalWeekday = new Map(workingHours.map((w) => [`${w.professionalId}|${w.weekday}`, w]));

  for (let day = new Date(from); day < to; day = new Date(day.getTime() + 86_400_000)) {
    const dayKey = isoDay(day);
    for (const professionalId of professionalIds) {
      const wh = hoursByProfessionalWeekday.get(`${professionalId}|${day.getUTCDay()}`);
      const marked = closuresFor(marksByDay.get(dayKey) ?? [], professionalId);
      const markedDayReason = marked.wholeDay;
      const onTimeOff = !!markedDayReason || timeOffs.some((t) => t.professionalId === professionalId && t.startDate <= day && t.endDate >= day);
      const working = wh ? { start: hhmmToMinutes(wh.startTime), end: hhmmToMinutes(wh.endTime) } : null;
      const override = overrideByKey.get(`${professionalId}|${dayKey}`) ?? null;
      const resolvedBreak = wh ? resolveBreak(wh, override) : null;
      const breakInterval = resolvedBreak ? { start: hhmmToMinutes(resolvedBreak.start), end: hhmmToMinutes(resolvedBreak.end) } : null;
      const dayBlocks = [...(blocksByKey.get(`${professionalId}|${dayKey}`) ?? []), ...marked.windows];

      const closed = buildClosedSegments({
        working,
        timeOff: onTimeOff,
        timeOffReason: markedDayReason ?? undefined,
        breakInterval,
        blocks: dayBlocks,
      });
      const open =
        !working || onTimeOff
          ? []
          : subtractIntervals([working], [...(busyByKey.get(`${professionalId}|${dayKey}`) ?? []), ...closed]);

      result.set(`${professionalId}|${dayKey}`, {
        open,
        closed,
        working: onTimeOff ? null : working,
        breakWindow: onTimeOff ? null : breakInterval,
        breakIsOverride: !!override && !onTimeOff,
        busy: busyByKey.get(`${professionalId}|${dayKey}`) ?? [],
      });
    }
  }
  return result;
}
