import { shopNow } from "@/lib/shop-time";
import "server-only";
import { prisma } from "@/lib/prisma";
import { dateOnly } from "@/lib/availability-helpers";

export async function listProfessionals(companyId: string) {
  return prisma.professional.findMany({
    where: { companyId },
    orderBy: { name: "asc" },
    include: { workingHours: { orderBy: { weekday: "asc" } }, services: { include: { service: true } } },
  });
}

export async function getProfessionalDetail(id: string, companyId: string) {
  return prisma.professional.findFirst({
    where: { id, companyId },
    include: {
      workingHours: { orderBy: { weekday: "asc" } },
      timeOffs: { orderBy: { startDate: "desc" } },
      services: { include: { service: true } },
      // Só bloqueios de hoje em diante — os passados não importam mais pra
      // gestão da agenda (histórico fica preservado no banco/auditoria).
      blocks: { where: { date: { gte: dateOnly(shopNow()) } }, orderBy: [{ date: "asc" }, { startTime: "asc" }] },
    },
  });
}

export async function listActiveProfessionalsWithServices(companyId: string) {
  const professionals = await prisma.professional.findMany({
    where: { companyId, active: true },
    orderBy: { name: "asc" },
    include: { services: { include: { service: true } } },
  });

  return professionals.map((b) => ({
    ...b,
    services: b.services.filter((bs) => bs.service.active),
  }));
}
