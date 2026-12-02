"use server";

import { prisma } from "@/lib/prisma";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { requireAdminContext } from "@/lib/require-admin";
import { getAvailableSlots } from "@/lib/availability";
import { loadCustomerSlotConfig } from "@/lib/customer-slot-settings";
import type { CustomerSlotConfig } from "@/lib/customer-slots";

async function computeSlots(professionalId: string, companyId: string, dateStr: string, totalDurationMinutes: number, allowOutsideHours = false, customerGrid?: CustomerSlotConfig) {
  const professional = await prisma.professional.findFirst({ where: { id: professionalId, companyId }, select: { id: true } });
  if (!professional) return [];

  const date = new Date(`${dateStr}T00:00:00.000Z`);
  const slots = await getAvailableSlots({ professionalId, date, totalDurationMinutes, allowOutsideHours, customerGrid });
  return slots.map((s) => ({ iso: s.start.toISOString(), label: s.label }));
}

/**
 * Usada pelo portal do cliente (booking-wizard.tsx). Só retorna horários de
 * um profissional da mesma empresa do CLIENTE autenticado — nunca de outra.
 */
export async function getAvailableSlotsAction(professionalId: string, dateStr: string, totalDurationMinutes: number) {
  const customer = await getCurrentCustomer();
  if (!customer) return [];
  // O cliente vê só a grade que a esmalteria definiu (padrão: de 45 em 45 min); a equipe, todos os horários.
  return computeSlots(professionalId, customer.companyId, dateStr, totalDurationMinutes, false, await loadCustomerSlotConfig(customer.companyId));
}

/**
 * Usada pelo painel administrativo (admin-booking-form.tsx), onde o
 * operador logado é um User (ADMIN/PROFESSIONAL), não um Customer — por isso
 * precisa da própria action, gated por requireAdminContext(). Reutilizar
 * getAvailableSlotsAction aqui (gated por getCurrentCustomer()) sempre
 * retornava lista vazia pra qualquer admin, já que ele nunca tem sessão de
 * cliente: esse era o bug relatado de "nenhum horário disponível em
 * nenhuma data" ao agendar pelo painel.
 */
export async function getAvailableSlotsForAdminAction(professionalId: string, dateStr: string, totalDurationMinutes: number, allowOutsideHours = false) {
  const user = await requireAdminContext();
  return computeSlots(professionalId, user.companyId, dateStr, totalDurationMinutes, allowOutsideHours === true);
}
