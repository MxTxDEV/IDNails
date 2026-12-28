"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createUserSession, hashPassword } from "@/lib/auth";
import { getAppBaseUrl } from "@/lib/app-url";
import { logAudit } from "@/lib/audit";
import { createCheckout, getMercadoPagoToken } from "@/lib/mercado-pago";
import { findOrderByToken, hashOrderToken, newOrderToken } from "@/lib/plan-orders";
import { PLANS, isPlanSlug, planWhatsappLink } from "@/lib/plans";
import { normalizeWhatsapp } from "@/lib/utils";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

const MAX_ORDERS_PER_HOUR = 6;

const orderSchema = z.object({
  plan: z.string().refine(isPlanSlug, "Plano inválido."),
  buyerName: z.string().trim().min(2, "Escreva o seu nome.").max(80),
  studioName: z.string().trim().min(2, "Escreva o nome do studio (ou o seu nome).").max(60),
  whatsapp: z.string().transform((v, ctx) => normalizeWhatsapp(v) ?? (ctx.addIssue({ code: "custom", message: "Confira o WhatsApp, com DDD." }), z.NEVER)),
  email: z.string().trim().toLowerCase().email("Confira o e-mail."),
  campaign: z.string().max(500).optional(),
});

/** Registra o pedido, abre a cobrança no Mercado Pago e devolve para onde levar a pessoa. */
export async function startCheckoutAction(_prev: ActionResult<{ url: string }> | undefined, formData: FormData): Promise<ActionResult<{ url: string }>> {
  try {
    const data = orderSchema.parse(Object.fromEntries(["plan", "buyerName", "studioName", "whatsapp", "email", "campaign"].map((k) => [k, formData.get(k) ?? ""])));
    const plan = data.plan as keyof typeof PLANS;
    const mpToken = await getMercadoPagoToken();
    if (!mpToken) return actionSuccess({ url: planWhatsappLink(plan) });

    if (await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })) {
      return actionError(new Error("Este e-mail já tem conta no IDNails. Entre com ele ou use outro e-mail."));
    }
    const recent = await prisma.planOrder.count({ where: { email: data.email, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (recent >= MAX_ORDERS_PER_HOUR) return actionError(new Error("Muitas tentativas com este e-mail. Espere um pouco e tente de novo."));

    const token = newOrderToken();
    const baseUrl = (await getAppBaseUrl()) ?? "";
    const order = await prisma.planOrder.create({
      data: {
        tokenHash: hashOrderToken(token),
        plan,
        amountCents: PLANS[plan].chargeCents,
        buyerName: data.buyerName,
        studioName: data.studioName,
        email: data.email,
        whatsapp: data.whatsapp,
        campaign: data.campaign || null,
      },
    });
    const checkout = await createCheckout(mpToken, { id: order.id, plan, buyerName: order.buyerName, email: order.email }, baseUrl, `${baseUrl}/checkout/pedido/${token}`);
    if (checkout.subscriptionId) await prisma.planOrder.update({ where: { id: order.id }, data: { mpSubscriptionId: checkout.subscriptionId } });
    return actionSuccess({ url: checkout.url });
  } catch (error) {
    return actionError(error);
  }
}

const passwordSchema = z.object({ code: z.string().min(1), password: z.string().min(8, "Use pelo menos 8 caracteres.").max(100) });

/** Quem pagou escolhe a senha e já entra. O link vale uma vez só. */
export async function activateAccessAction(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  try {
    const data = passwordSchema.parse({ code: formData.get("code"), password: formData.get("password") });
    const order = await findOrderByToken(data.code);
    if (!order?.companyId || order.status !== "PAID") return actionError(new Error("O pagamento deste pedido ainda não foi confirmado."));

    const passwordHash = await hashPassword(data.password);
    const user = await prisma.$transaction(async (tx) => {
      const claimed = await tx.planOrder.updateMany({ where: { id: order.id, accessUsedAt: null }, data: { accessUsedAt: new Date() } });
      if (claimed.count === 0) throw new Error("Este link já foi usado. Entre com o seu e-mail e a senha que você criou.");
      return tx.user.update({ where: { email: order.email, companyId: order.companyId }, data: { passwordHash } });
    });
    await createUserSession(user.id);
    await logAudit({ companyId: order.companyId, userId: user.id, action: "access_activated_by_purchase", entityType: "plan_order", entityId: order.id });
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/dashboard");
}
