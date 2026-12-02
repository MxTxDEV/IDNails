"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminContext } from "@/lib/require-admin";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

const professionalSchema = z.object({
  name: z.string().min(2, "Informe o nome do profissional."),
  phone: z.string().optional().or(z.literal("")),
  photoUrl: z.string().optional().or(z.literal("")),
  specialties: z.string().optional().or(z.literal("")),
});

export async function createProfessionalAction(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  let newProfessionalId: string;
  try {
    const user = await requireAdminContext();
    const data = professionalSchema.parse({
      name: formData.get("name"),
      phone: formData.get("phone"),
      photoUrl: formData.get("photoUrl"),
      specialties: formData.get("specialties"),
    });

    const created = await prisma.professional.create({
      data: {
        companyId: user.companyId,
        name: data.name,
        phone: data.phone || undefined,
        photoUrl: data.photoUrl || undefined,
        specialties: data.specialties ? data.specialties.split(",").map((s) => s.trim()).filter(Boolean) : [],
      },
    });
    newProfessionalId = created.id;
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/admin/professionals");
  redirect(`/admin/professionals/${newProfessionalId}`);
}

export async function updateProfessionalAction(
  id: string,
  _prev: ActionResult | undefined,
  formData: FormData
): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    const data = professionalSchema.parse({
      name: formData.get("name"),
      phone: formData.get("phone"),
      photoUrl: formData.get("photoUrl"),
      specialties: formData.get("specialties"),
    });

    const result = await prisma.professional.updateMany({
      where: { id, companyId: user.companyId },
      data: {
        name: data.name,
        phone: data.phone || null,
        photoUrl: data.photoUrl || null,
        specialties: data.specialties ? data.specialties.split(",").map((s) => s.trim()).filter(Boolean) : [],
      },
    });
    if (result.count === 0) return actionError(new Error("Profissional não encontrado."));
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/admin/professionals");
  revalidatePath(`/admin/professionals/${id}`);
  return actionSuccess();
}

export async function toggleProfessionalActiveAction(id: string, active: boolean) {
  const user = await requireAdminContext();
  await prisma.professional.updateMany({ where: { id, companyId: user.companyId }, data: { active } });
  revalidatePath("/admin/professionals");
}

/** Garante que o profissional pertence à empresa do usuário logado antes de qualquer escrita em tabelas filhas (horários, folgas, serviços vinculados). */
async function assertProfessionalOwnership(professionalId: string, companyId: string) {
  const professional = await prisma.professional.findFirst({ where: { id: professionalId, companyId }, select: { id: true } });
  if (!professional) throw new Error("Profissional não encontrado.");
}

const workingHourSchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: z.string().min(1),
  endTime: z.string().min(1),
  // .nullish() (não .optional()) porque o formulário compacto de "Ativar
  // dia" (dia sem horário definido) nem envia esses campos — FormData.get()
  // retorna null pra chave ausente, e .optional() só aceita undefined,
  // rejeitando null e fazendo o upsert falhar silenciosamente.
  breakStart: z.string().nullish(),
  breakEnd: z.string().nullish(),
});

export async function upsertWorkingHourAction(professionalId: string, formData: FormData): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    await assertProfessionalOwnership(professionalId, user.companyId);
    const data = workingHourSchema.parse({
      weekday: formData.get("weekday"),
      startTime: formData.get("startTime"),
      endTime: formData.get("endTime"),
      breakStart: formData.get("breakStart"),
      breakEnd: formData.get("breakEnd"),
    });

    await prisma.professionalWorkingHour.upsert({
      where: { professionalId_weekday: { professionalId, weekday: data.weekday } },
      update: {
        startTime: data.startTime,
        endTime: data.endTime,
        breakStart: data.breakStart || null,
        breakEnd: data.breakEnd || null,
      },
      create: {
        professionalId,
        weekday: data.weekday,
        startTime: data.startTime,
        endTime: data.endTime,
        breakStart: data.breakStart || null,
        breakEnd: data.breakEnd || null,
      },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath(`/admin/professionals/${professionalId}`);
  return actionSuccess();
}

export async function removeWorkingHourAction(professionalId: string, weekday: number) {
  const user = await requireAdminContext();
  await assertProfessionalOwnership(professionalId, user.companyId);
  await prisma.professionalWorkingHour.deleteMany({ where: { professionalId, weekday } });
  revalidatePath(`/admin/professionals/${professionalId}`);
}

const timeOffSchema = z.object({
  startDate: z.string().min(1, "Informe a data inicial."),
  endDate: z.string().min(1, "Informe a data final."),
  reason: z.string().optional().or(z.literal("")),
});

export async function createTimeOffAction(professionalId: string, formData: FormData): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    await assertProfessionalOwnership(professionalId, user.companyId);
    const data = timeOffSchema.parse({
      startDate: formData.get("startDate"),
      endDate: formData.get("endDate"),
      reason: formData.get("reason"),
    });

    await prisma.professionalTimeOff.create({
      data: {
        professionalId,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        reason: data.reason || undefined,
      },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath(`/admin/professionals/${professionalId}`);
  return actionSuccess();
}

export async function removeTimeOffAction(professionalId: string, timeOffId: string) {
  const user = await requireAdminContext();
  await assertProfessionalOwnership(professionalId, user.companyId);
  await prisma.professionalTimeOff.deleteMany({ where: { id: timeOffId, professionalId } });
  revalidatePath(`/admin/professionals/${professionalId}`);
}

export async function toggleProfessionalServiceAction(professionalId: string, serviceId: string, enabled: boolean) {
  const user = await requireAdminContext();
  await assertProfessionalOwnership(professionalId, user.companyId);
  const service = await prisma.service.findFirst({ where: { id: serviceId, companyId: user.companyId }, select: { id: true } });
  if (!service) throw new Error("Serviço não encontrado.");

  if (enabled) {
    await prisma.professionalService.upsert({
      where: { professionalId_serviceId: { professionalId, serviceId } },
      update: {},
      create: { professionalId, serviceId },
    });
  } else {
    await prisma.professionalService.deleteMany({ where: { professionalId, serviceId } });
  }
  revalidatePath(`/admin/professionals/${professionalId}`);
}
