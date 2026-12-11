import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";

export type DayMarkRow = {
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
};

const toRow = (m: {
  id: string;
  date: Date;
  kind: string;
  professionalId: string | null;
  professional: { name: string } | null;
  title: string | null;
  startTime: string | null;
  endTime: string | null;
  isPrivate: boolean;
}): DayMarkRow => ({
  id: m.id,
  date: m.date.toISOString().slice(0, 10),
  kind: m.kind,
  professionalId: m.professionalId,
  professionalName: m.professional?.name ?? null,
  title: m.title,
  startTime: m.startTime,
  endTime: m.endTime,
  isPrivate: m.isPrivate,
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

/** Marcas no intervalo [from, to) (datas), já serializáveis pra ir pra tela. */
export async function listDayMarksInRange(companyId: string, from: Date, to: Date, viewer?: MarkViewer): Promise<DayMarkRow[]> {
  const marks = await prisma.calendarDayMark.findMany({
    where: { companyId, date: { gte: from, lt: to }, ...visibleTo(viewer) },
    include: { professional: { select: { name: true } } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }, { kind: "asc" }],
  });
  return marks.map(toRow);
}

/** Próximas marcas (de hoje em diante) pra lista da tela de marcação. */
export async function listUpcomingDayMarks(companyId: string, limit = 60, viewer?: MarkViewer): Promise<DayMarkRow[]> {
  const now = shopNow();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const marks = await prisma.calendarDayMark.findMany({
    where: { companyId, date: { gte: today }, ...visibleTo(viewer) },
    include: { professional: { select: { name: true } } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }, { kind: "asc" }],
    take: limit,
  });
  return marks.map(toRow);
}
