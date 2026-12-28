import type { prisma } from "@/lib/prisma";
import { occurrencesInRange } from "@/lib/day-marks";

/**
 * Marcas que FECHAM a agenda (feriado, folga, fora de expediente e compromisso marcado para bloquear) com as
 * datas já expandidas: compromisso que se repete vira uma linha por data em que cai em [from, to). É o que o
 * motor de disponibilidade, o calendário e as recorrências consultam — uma regra só para todos.
 *
 * `professionalIds`: marcas da manicure toda (professionalId nulo) ou de algum desses profissionais.
 */
type MarkClient = Pick<typeof prisma, "calendarDayMark">;

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function findBlockingMarks(client: MarkClient, params: { companyId: string; from: Date; to: Date; professionalIds: string[] }) {
  const { companyId, from, to, professionalIds } = params;
  const marks = await client.calendarDayMark.findMany({
    where: {
      companyId,
      OR: [{ professionalId: null }, { professionalId: { in: professionalIds } }],
      AND: [
        { OR: [{ kind: { not: "REMINDER" } }, { blocksSlot: true }] },
        {
          OR: [
            { recurrence: null, date: { gte: from, lt: to } },
            { recurrence: { not: null }, date: { lt: to }, OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: from } }] },
          ],
        },
      ],
    },
  });
  const fromIso = iso(from);
  const toIso = iso(to);
  const out: (typeof marks)[number][] = [];
  for (const mark of marks) {
    const dates = occurrencesInRange(
      { date: iso(mark.date), recurrence: mark.recurrence, recurrenceEnd: mark.recurrenceEnd ? iso(mark.recurrenceEnd) : null, skipDates: mark.skipDates },
      fromIso,
      toIso
    );
    for (const date of dates) out.push({ ...mark, date: new Date(`${date}T00:00:00.000Z`) });
  }
  return out;
}

/** Marcas que fecham a agenda de UM profissional em UM dia. */
export function findBlockingMarksOnDay(client: MarkClient, companyId: string, professionalId: string, day: Date) {
  return findBlockingMarks(client, { companyId, from: day, to: new Date(day.getTime() + 86_400_000), professionalIds: [professionalId] });
}
