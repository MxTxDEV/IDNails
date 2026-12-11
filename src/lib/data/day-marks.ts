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
}): DayMarkRow => ({
  id: m.id,
  date: m.date.toISOString().slice(0, 10),
  kind: m.kind,
  professionalId: m.professionalId,
  professionalName: m.professional?.name ?? null,
  title: m.title,
  startTime: m.startTime,
  endTime: m.endTime,
});

/**
 * Quem está olhando a agenda. O ADMIN vê tudo; o profissional vê as marcas da manicure e, entre os lembretes,
 * só os da equipe toda e os dele (lembrete é anotação pessoal, não aparece para os outros profissionais).
 */
export type MarkViewer = { role: string; professionalId: string | null };

function visibleTo(viewer?: MarkViewer) {
  if (!viewer || viewer.role === "ADMIN") return {};
  return {
    OR: [{ kind: { not: "REMINDER" } }, { professionalId: null }, ...(viewer.professionalId ? [{ professionalId: viewer.professionalId }] : [])],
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
