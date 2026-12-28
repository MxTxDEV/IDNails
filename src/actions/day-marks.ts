"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminContext, type CompanyUser } from "@/lib/require-admin";
import { shopNow } from "@/lib/shop-time";
import { logAudit } from "@/lib/audit";
import { appointmentClientName } from "@/lib/appointment-client";
import { hhmmToMinutes } from "@/lib/quick-slots";
import { MARK_KINDS, MARK_LABEL, RECURRENCES, RECURRENCE_LABEL, isRecurrence, occurrencesInRange, validateMarkWindow, validateReminderTime } from "@/lib/day-marks";
import { formatDate, formatTime } from "@/lib/utils";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

/**
 * Marcar dias na agenda: feriado, folga e fora de expediente (só ADMIN) e COMPROMISSO — anotação pessoal que não
 * bloqueia nada e que o profissional também pode criar (sempre para si mesmo) e apagar. O administrador pode
 * deixar o compromisso privado (só ele enxerga).
 */

const MAX_DAYS = 62;
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

const markSchema = z.object({
  kind: z.enum(MARK_KINDS),
  startDate: dateString,
  /** Vazio = só o dia de início. */
  endDate: dateString.optional().or(z.literal("")),
  /** Vazio = toda a manicure. */
  professionalId: z.string().optional().or(z.literal("")),
  title: z.string().trim().max(60, "Título muito longo (máx. 60).").optional().or(z.literal("")),
  /** Só compromisso: repete toda semana ou todo mês a partir de `startDate` (vazio = não repete). */
  recurrence: z.enum(RECURRENCES).optional().or(z.literal("")),
  /** Última data (inclusive) da repetição; vazio = sem fim. */
  recurrenceUntil: dateString.optional().or(z.literal("")),
  /** Compromisso com início e fim: true = bloqueia esse horário na agenda (ninguém agenda ali). */
  blocksSlot: z.boolean().optional(),
  /** Só compromisso do administrador: true = privado (só ele enxerga). */
  onlyMe: z.boolean().optional(),
  startTime: z.string().optional().or(z.literal("")),
  endTime: z.string().optional().or(z.literal("")),
});

export type DayMarkInput = z.input<typeof markSchema>;

function revalidate() {
  revalidatePath("/admin/appointments");
  revalidatePath("/admin/dashboard");
  revalidatePath("/portal/[company]", "layout");
}

/** Lista as datas (UTC, meia-noite) de startDate a endDate, validando limites. */
function expandDates(startDate: string, endDate?: string): Date[] {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate || startDate}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new Error("Data inválida.");
  if (end < start) throw new Error("A data final precisa ser depois da inicial.");
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (days > MAX_DAYS) throw new Error(`Marque no máximo ${MAX_DAYS} dias de uma vez.`);
  return Array.from({ length: days }, (_, i) => new Date(start.getTime() + i * 86_400_000));
}

/** Quem pode criar o quê: só o ADMIN fecha a agenda; compromisso é de qualquer um da equipe. */
function assertCanMark(user: CompanyUser, kind: (typeof MARK_KINDS)[number]) {
  if (kind !== "REMINDER" && user.role !== "ADMIN") throw new Error("Só o administrador pode marcar feriado, folga ou fora de expediente.");
}

async function parse(input: DayMarkInput, user: CompanyUser) {
  const companyId = user.companyId;
  const data = markSchema.parse(input);
  assertCanMark(user, data.kind);
  const isReminder = data.kind === "REMINDER";
  if (isReminder && !data.title) throw new Error("Dê um nome ao compromisso.");
  const windowProblem =
    data.kind === "OUT_OF_HOURS"
      ? validateMarkWindow(data.startTime || null, data.endTime || null)
      : isReminder
        ? validateReminderTime(data.startTime || null, data.endTime || null, !!data.blocksSlot)
        : null;
  if (windowProblem) throw new Error(windowProblem);

  const today = new Date(Date.UTC(shopNow().getUTCFullYear(), shopNow().getUTCMonth(), shopNow().getUTCDate()));
  // Compromisso que se repete é uma regra só, que parte do dia de início: o intervalo "até" não se aplica.
  const recurrence = isReminder && isRecurrence(data.recurrence) ? data.recurrence : null;
  const dates = expandDates(data.startDate, recurrence ? undefined : data.endDate || undefined);
  const recurrenceEnd = recurrence && data.recurrenceUntil ? new Date(`${data.recurrenceUntil}T00:00:00.000Z`) : null;
  if (recurrenceEnd && recurrenceEnd < dates[0]) throw new Error("O fim da repetição precisa ser depois do dia de início.");
  // Série que ainda vale (sem fim, ou com fim de hoje em diante) pode começar no passado; o resto não.
  const lastDate = recurrence ? (recurrenceEnd ?? today) : dates[dates.length - 1];
  if (lastDate < today) throw new Error("Esse período já passou.");

  // Profissional só cria compromisso para si mesmo, seja qual for o valor enviado pela tela.
  let requestedProfessionalId = data.professionalId || "";
  if (user.role !== "ADMIN") {
    if (!user.professionalId) throw new Error("Seu usuário não está ligado a um profissional.");
    requestedProfessionalId = user.professionalId;
  }
  let professionalName: string | null = null;
  if (requestedProfessionalId) {
    const professional = await prisma.professional.findFirst({ where: { id: requestedProfessionalId, companyId }, select: { name: true } });
    if (!professional) throw new Error("Profissional não encontrado.");
    professionalName = professional.name;
  }
  // Feriado vale para a manicure toda; só folga e fora de expediente podem ser de um profissional.
  const professionalId = data.kind === "HOLIDAY" ? null : requestedProfessionalId || null;
  const hasWindow = data.kind === "OUT_OF_HOURS" && !!data.startTime && !!data.endTime;
  // Compromisso: horário opcional; o fim só vale se houver início. "Privado" (só o administrador) é independente
  // de para quem vale: o profissional escolhido (ou a equipe toda) é quem fica indisponível se bloquear o horário.
  if (isReminder) {
    const isPrivate = user.role === "ADMIN" && !!data.onlyMe;
    const startTime = data.startTime || null;
    const endTime = startTime && data.endTime ? data.endTime : null;
    return {
      kind: data.kind,
      dates,
      isPrivate,
      // Só bloqueia com janela completa (a validação acima já exige início e fim quando bloqueia).
      blocksSlot: !!data.blocksSlot && !!startTime && !!endTime,
      recurrence,
      recurrenceEnd,
      professionalId,
      professionalName: professionalId ? professionalName : null,
      title: data.title || null,
      startTime,
      endTime,
    };
  }
  return {
    kind: data.kind,
    dates,
    isPrivate: false,
    blocksSlot: false,
    recurrence: null,
    recurrenceEnd: null,
    professionalId,
    professionalName: professionalId ? professionalName : null,
    title: data.title || null,
    startTime: hasWindow ? (data.startTime as string) : null,
    endTime: hasWindow ? (data.endTime as string) : null,
  };
}

/** Datas a conferir contra agendamentos já marcados: as do período, ou — compromisso que se repete — o próximo ano. */
function conflictDates(parsed: { dates: Date[]; recurrence: string | null; recurrenceEnd: Date | null }): Date[] {
  if (!parsed.recurrence) return parsed.dates;
  const start = parsed.dates[0].toISOString().slice(0, 10);
  const today = new Date(Date.UTC(shopNow().getUTCFullYear(), shopNow().getUTCMonth(), shopNow().getUTCDate()));
  const from = today.toISOString().slice(0, 10) > start ? today.toISOString().slice(0, 10) : start;
  const to = new Date(Date.parse(`${from}T00:00:00.000Z`) + 366 * 86_400_000).toISOString().slice(0, 10);
  const occurrences = occurrencesInRange(
    { date: start, recurrence: parsed.recurrence, recurrenceEnd: parsed.recurrenceEnd ? parsed.recurrenceEnd.toISOString().slice(0, 10) : null, skipDates: [] },
    from,
    to
  );
  return occurrences.map((d) => new Date(`${d}T00:00:00.000Z`));
}

/** Agendamentos ativos que ficariam "dentro" do que está sendo fechado (a marcação não cancela nada sozinha). */
async function affectedAppointments(
  companyId: string,
  parsed: { dates: Date[]; professionalId: string | null; startTime: string | null; endTime: string | null }
) {
  const rows = await prisma.appointment.findMany({
    where: {
      companyId,
      status: { in: ["PENDING", "CONFIRMED"] },
      appointmentDate: { in: parsed.dates },
      ...(parsed.professionalId ? { professionalId: parsed.professionalId } : {}),
    },
    include: { customer: true, professional: { select: { name: true } } },
    orderBy: { startTime: "asc" },
  });
  const winStart = parsed.startTime ? hhmmToMinutes(parsed.startTime) : null;
  const winEnd = parsed.endTime ? hhmmToMinutes(parsed.endTime) : null;
  return rows.filter((a) => {
    if (winStart === null || winEnd === null) return true;
    const s = a.startTime.getUTCHours() * 60 + a.startTime.getUTCMinutes();
    const e = a.endTime.getUTCHours() * 60 + a.endTime.getUTCMinutes() || 24 * 60;
    return s < winEnd && e > winStart;
  });
}

/** Antes de gravar: quantos agendamentos já marcados caem nesses dias (a tela pede confirmação). */
export async function previewDayMarksAction(input: DayMarkInput): Promise<ActionResult<{ days: number; appointments: number; examples: string[] }>> {
  try {
    const user = await requireAdminContext();
    const parsed = await parse(input, user);
    // Compromisso só afeta agendamentos se bloquear o horário; os que repetem contam o próximo ano.
    const affected = parsed.kind === "REMINDER" && !parsed.blocksSlot ? [] : await affectedAppointments(user.companyId, { ...parsed, dates: conflictDates(parsed) });
    return actionSuccess({
      days: parsed.dates.length,
      appointments: affected.length,
      examples: affected.slice(0, 5).map((a) => `${formatDate(a.appointmentDate)} ${formatTime(a.startTime)} — ${appointmentClientName(a)} (${a.professional.name})`),
    });
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Marca os dias. Se já havia a mesma marcação (mesmo tipo, dia e escopo), ela é substituída — exceto compromisso,
 * em que pode haver vários no mesmo dia (cada um é um compromisso diferente).
 */
export async function createDayMarksAction(input: DayMarkInput): Promise<ActionResult<{ days: number }>> {
  try {
    const user = await requireAdminContext();
    const parsed = await parse(input, user);

    await prisma.$transaction(async (tx) => {
      if (parsed.kind !== "REMINDER") {
        await tx.calendarDayMark.deleteMany({
          where: { companyId: user.companyId, kind: parsed.kind, professionalId: parsed.professionalId, date: { in: parsed.dates } },
        });
      }
      await tx.calendarDayMark.createMany({
        data: parsed.dates.map((date) => ({
          companyId: user.companyId,
          date,
          kind: parsed.kind,
          professionalId: parsed.professionalId,
          isPrivate: parsed.isPrivate,
          blocksSlot: parsed.blocksSlot,
          recurrence: parsed.recurrence,
          recurrenceEnd: parsed.recurrenceEnd,
          title: parsed.title,
          startTime: parsed.startTime,
          endTime: parsed.endTime,
          createdByUserId: user.id,
        })),
      });
    });

    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "calendar_day_marked",
      entityType: "calendar_day_mark",
      entityId: user.companyId,
      metadata: {
        kind: parsed.kind,
        label: MARK_LABEL[parsed.kind],
        from: parsed.dates[0].toISOString().slice(0, 10),
        to: parsed.dates[parsed.dates.length - 1].toISOString().slice(0, 10),
        professionalId: parsed.professionalId,
        isPrivate: parsed.isPrivate,
        blocksSlot: parsed.blocksSlot,
        recurrence: parsed.recurrence ? RECURRENCE_LABEL[parsed.recurrence] : null,
        title: parsed.title,
        window: parsed.startTime ? `${parsed.startTime}–${parsed.endTime}` : null,
      },
    });
    revalidate();
    return actionSuccess({ days: parsed.dates.length });
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Remove uma marcação (o dia volta ao expediente normal). Profissional só apaga os próprios compromissos; o
 * privado é só de quem criou. Em compromisso que se repete, `occurrenceDate` apaga só aquele dia (a série
 * continua); sem ela, a série inteira some.
 */
export async function deleteDayMarkAction(id: string, occurrenceDate?: string): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    const mark = await prisma.calendarDayMark.findFirst({ where: { id, companyId: user.companyId } });
    if (!mark || (mark.isPrivate && mark.createdByUserId !== user.id)) return actionError(new Error("Marcação não encontrada."));
    if (user.role !== "ADMIN") {
      const own = mark.kind === "REMINDER" && (mark.professionalId ? mark.professionalId === user.professionalId : mark.createdByUserId === user.id);
      if (!own) return actionError(new Error("Você só pode apagar os seus próprios compromissos."));
    }
    if (occurrenceDate && mark.recurrence) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(occurrenceDate)) return actionError(new Error("Data inválida."));
      // Sem duplicar: apagar o mesmo dia duas vezes não muda nada.
      if (!mark.skipDates.includes(occurrenceDate)) {
        await prisma.calendarDayMark.update({ where: { id }, data: { skipDates: [...mark.skipDates, occurrenceDate] } });
      }
      await logAudit({
        companyId: user.companyId,
        userId: user.id,
        action: "calendar_day_unmarked",
        entityType: "calendar_day_mark",
        entityId: id,
        metadata: { kind: mark.kind, occurrence: occurrenceDate, professionalId: mark.professionalId },
      });
      revalidate();
      return actionSuccess();
    }
    await prisma.calendarDayMark.delete({ where: { id } });
    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "calendar_day_unmarked",
      entityType: "calendar_day_mark",
      entityId: id,
      metadata: { kind: mark.kind, date: mark.date.toISOString().slice(0, 10), professionalId: mark.professionalId },
    });
    revalidate();
    return actionSuccess();
  } catch (error) {
    return actionError(error);
  }
}
