import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";
import { nextOccurrence, occurrencesInRange, type RecurrenceRule } from "@/lib/day-marks";

export type DayMarkRow = {
  /** Id da marcação. Numa série que se repete, é o mesmo em todas as datas (`date` diz qual ocorrência é). */
  id: string;
  /** YYYY-MM-DD */
  date: string;
  kind: string;
  professionalId: string | null;
  professionalName: string | null;
  title: string | null;
  startTime: string | null;
  endTime: string | null;
  /** Compromisso privado: só quem criou enxerga. */
  isPrivate: boolean;
  /** Compromisso que bloqueia o horário (início–fim) na agenda. */
  blocksSlot: boolean;
  /** WEEKLY | MONTHLY quando o compromisso se repete; null caso contrário. */
  recurrence: string | null;
  /** YYYY-MM-DD — última data da repetição; null = sem fim. */
  recurrenceEnd: string | null;
};

type MarkRecord = {
  id: string;
  date: Date;
  kind: string;
  professionalId: string | null;
  professional: { name: string } | null;
  title: string | null;
  startTime: string | null;
  endTime: string | null;
  isPrivate: boolean;
  blocksSlot: boolean;
  recurrence: string | null;
  recurrenceEnd: Date | null;
  skipDates: string[];
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

const toRow = (m: MarkRecord, date = iso(m.date)): DayMarkRow => ({
  id: m.id,
  date,
  kind: m.kind,
  professionalId: m.professionalId,
  professionalName: m.professional?.name ?? null,
  title: m.title,
  startTime: m.startTime,
  endTime: m.endTime,
  isPrivate: m.isPrivate,
  blocksSlot: m.blocksSlot,
  recurrence: m.recurrence,
  recurrenceEnd: m.recurrenceEnd ? iso(m.recurrenceEnd) : null,
});

const ruleOf = (m: MarkRecord): RecurrenceRule => ({
  date: iso(m.date),
  recurrence: m.recurrence,
  recurrenceEnd: m.recurrenceEnd ? iso(m.recurrenceEnd) : null,
  skipDates: m.skipDates,
});

/**
 * Quem está olhando a agenda. Compromisso privado só aparece para quem criou (nem o administrador vê o de outro).
 * Fora isso, o ADMIN vê tudo; o profissional vê as marcas da manicure e, entre os compromissos, só os da equipe
 * toda e os dele (não aparecem para os outros profissionais).
 */
export type MarkViewer = { id: string; role: string; professionalId: string | null };

function visibleTo(viewer?: MarkViewer) {
  if (!viewer) return {};
  const notPrivate = { OR: [{ isPrivate: false }, { createdByUserId: viewer.id }] };
  if (viewer.role === "ADMIN") return notPrivate;
  return {
    AND: [
      notPrivate,
      { OR: [{ kind: { not: "REMINDER" } }, { professionalId: null }, ...(viewer.professionalId ? [{ professionalId: viewer.professionalId }] : [])] },
    ],
  };
}

const order = (a: DayMarkRow, b: DayMarkRow) =>
  a.date.localeCompare(b.date) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.kind.localeCompare(b.kind);

/**
 * Marcas no intervalo [from, to) (datas), já serializáveis pra ir pra tela. Compromisso que se repete vira uma
 * linha por data em que cai dentro do intervalo (as datas são calculadas, não ficam gravadas).
 */
export async function listDayMarksInRange(companyId: string, from: Date, to: Date, viewer?: MarkViewer): Promise<DayMarkRow[]> {
  const fromIso = iso(from);
  const toIso = iso(to);
  const marks = await prisma.calendarDayMark.findMany({
    where: {
      AND: [
        { companyId },
        visibleTo(viewer),
        {
          OR: [
            { recurrence: null, date: { gte: from, lt: to } },
            { recurrence: { not: null }, date: { lt: to }, OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: from } }] },
          ],
        },
      ],
    },
    include: { professional: { select: { name: true } } },
  });
  const rows: DayMarkRow[] = [];
  for (const m of marks) {
    for (const date of occurrencesInRange(ruleOf(m), fromIso, toIso)) rows.push(toRow(m, date));
  }
  return rows.sort(order);
}

/**
 * Próximas marcas (de hoje em diante) pra lista da tela de marcação. Compromisso que se repete aparece uma vez,
 * na próxima data em que cai.
 */
export async function listUpcomingDayMarks(companyId: string, limit = 60, viewer?: MarkViewer): Promise<DayMarkRow[]> {
  const now = shopNow();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todayIso = iso(today);
  const marks = await prisma.calendarDayMark.findMany({
    where: {
      AND: [
        { companyId },
        visibleTo(viewer),
        { OR: [{ recurrence: null, date: { gte: today } }, { recurrence: { not: null }, OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: today } }] }] },
      ],
    },
    include: { professional: { select: { name: true } } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }, { kind: "asc" }],
    take: limit * 4,
  });
  const rows: DayMarkRow[] = [];
  for (const m of marks) {
    if (!m.recurrence) {
      rows.push(toRow(m));
      continue;
    }
    const next = nextOccurrence(ruleOf(m), todayIso);
    if (next) rows.push(toRow(m, next));
  }
  return rows.sort(order).slice(0, limit);
}
