"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminOnly } from "@/lib/require-admin";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

const goalSchema = z.object({
  title: z.string().min(2, "Informe um título."),
  type: z.enum(["REVENUE", "APPOINTMENTS", "PROFESSIONAL_REVENUE"]),
  targetValue: z.coerce.number().positive("Informe uma meta válida."),
  startDate: z.string().min(1, "Informe a data inicial."),
  endDate: z.string().min(1, "Informe a data final."),
  professionalId: z.string().optional().or(z.literal("")),
});

export async function createGoalAction(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  try {
    const user = await requireAdminOnly();
    const data = goalSchema.parse({
      title: formData.get("title"),
      type: formData.get("type"),
      targetValue: formData.get("targetValue"),
      startDate: formData.get("startDate"),
      endDate: formData.get("endDate"),
      professionalId: formData.get("professionalId"),
    });

    if (data.type === "PROFESSIONAL_REVENUE" && !data.professionalId) {
      return actionError(new Error("Selecione o profissional para uma meta por profissional."));
    }

    if (data.professionalId) {
      const professional = await prisma.professional.findFirst({ where: { id: data.professionalId, companyId: user.companyId }, select: { id: true } });
      if (!professional) return actionError(new Error("Profissional não encontrado."));
    }

    await prisma.financialGoal.create({
      data: {
        companyId: user.companyId,
        title: data.title,
        type: data.type,
        targetValue: data.targetValue,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        professionalId: data.type === "PROFESSIONAL_REVENUE" ? data.professionalId || null : null,
      },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/admin/goals");
  return actionSuccess();
}

export async function deleteGoalAction(id: string) {
  const user = await requireAdminOnly();
  await prisma.financialGoal.deleteMany({ where: { id, companyId: user.companyId } });
  revalidatePath("/admin/goals");
}
