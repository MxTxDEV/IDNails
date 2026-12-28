import "server-only";
import { createHash, randomBytes } from "crypto";
import type { PlanOrder, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { PLANS, isPlanSlug } from "@/lib/plans";
import { findPaymentsOfOrder, getMercadoPagoToken, getPayment, getSubscription, getSubscriptionCharge } from "@/lib/mercado-pago";
import { addMonths, paymentOutcome, type MpPayment, type MpSubscription } from "@/lib/mercado-pago-rules";

/** Pedidos do site: confirma o pagamento no Mercado Pago e cria a conta de quem pagou. */

export const newOrderToken = () => randomBytes(24).toString("base64url");
export const hashOrderToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const findOrderByToken = (token: string) => prisma.planOrder.findUnique({ where: { tokenHash: hashOrderToken(token) } });

function slugify(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "studio";
}

async function freeSlug(tx: Prisma.TransactionClient, name: string) {
  const base = slugify(name);
  if (!(await tx.company.findUnique({ where: { slug: base }, select: { id: true } }))) return base;
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/** Cria empresa + administradora do pedido pago, uma única vez. A senha é sorteada: a pessoa escolhe a dela pelo link. */
async function createAccount(tx: Prisma.TransactionClient, order: PlanOrder) {
  if (order.companyId) return;
  if (await tx.user.findUnique({ where: { email: order.email }, select: { id: true } })) {
    await tx.planOrder.update({ where: { id: order.id }, data: { problem: "Já existe uma conta com este e-mail. Fale com a cliente e ligue o pagamento à conta dela." } });
    return;
  }
  const company = await tx.company.create({
    data: {
      name: order.studioName,
      tradeName: order.studioName,
      slug: await freeSlug(tx, order.studioName),
      whatsapp: order.whatsapp,
      email: order.email,
      status: "ACTIVE",
      plan: order.plan.toUpperCase(),
      systemSettings: { create: { key: "system_name", value: order.studioName } },
      users: { create: { name: order.buyerName, email: order.email, passwordHash: await hashPassword(randomBytes(24).toString("hex")), role: "ADMIN" } },
    },
  });
  await tx.planOrder.update({ where: { id: order.id }, data: { companyId: company.id, problem: null } });
  await tx.auditLog.create({ data: { companyId: company.id, action: "company_created_by_purchase", entityType: "plan_order", entityId: order.id } });
}

/** Trava o pedido: dois avisos do mesmo pagamento chegando juntos não criam duas contas. */
async function withLockedOrder(orderId: string, run: (tx: Prisma.TransactionClient, order: PlanOrder) => Promise<void>) {
  await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM plan_orders WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.planOrder.findUnique({ where: { id: orderId } });
      if (order) await run(tx, order);
    },
    { timeout: 15_000 }
  );
}

async function applyPayment(orderId: string, payment: MpPayment) {
  await withLockedOrder(orderId, async (tx, order) => {
    const outcome = paymentOutcome(payment, order.amountCents);
    if (outcome === "REFUNDED") {
      // Só o estorno do último pagamento muda o pedido; a conta não é bloqueada sozinha.
      if (order.mpPaymentId === String(payment.id)) await tx.planOrder.update({ where: { id: order.id }, data: { status: "REFUNDED" } });
      return;
    }
    if (outcome !== "PAID") return;
    if (order.mpPaymentId !== String(payment.id)) {
      const paidAt = payment.date_approved ? new Date(payment.date_approved) : new Date();
      const months = isPlanSlug(order.plan) ? PLANS[order.plan].months : 1;
      const paidUntil = addMonths(paidAt, months);
      if (order.paidUntil && order.paidUntil > paidUntil) return; // aviso antigo repetido
      await tx.planOrder.update({
        where: { id: order.id },
        data: { status: "PAID", mpPaymentId: String(payment.id), paidAt: order.paidAt ?? paidAt, paidUntil },
      });
    }
    await createAccount(tx, order);
  });
}

async function applySubscription(orderId: string, subscription: MpSubscription) {
  await withLockedOrder(orderId, async (tx, order) => {
    if (subscription.status === "authorized" && order.status !== "REFUNDED") {
      // Cartão aceito e renovação ligada: a primeira cobrança sai em seguida e chega como pagamento.
      await tx.planOrder.update({ where: { id: order.id }, data: { status: "PAID", mpSubscriptionId: subscription.id, paidAt: order.paidAt ?? new Date() } });
      await createAccount(tx, order);
    } else if ((subscription.status === "cancelled" || subscription.status === "paused") && order.status === "PAID") {
      await tx.planOrder.update({ where: { id: order.id }, data: { status: "CANCELED" } });
    }
  });
}

/** Aviso do Mercado Pago. O corpo só diz "olhe o item X": o que vale é o que a API responde com o nosso token. */
export async function handleMercadoPagoEvent(type: string, id: string) {
  const token = await getMercadoPagoToken();
  if (!token) return;

  if (type === "payment") {
    const payment = await getPayment(token, id);
    if (payment.external_reference) await applyPayment(payment.external_reference, payment);
  } else if (type === "subscription_preapproval") {
    const subscription = await getSubscription(token, id);
    if (subscription.external_reference) await applySubscription(subscription.external_reference, subscription);
  } else if (type === "subscription_authorized_payment") {
    const charge = await getSubscriptionCharge(token, id);
    if (!charge.preapproval_id || !charge.payment?.id) return;
    const order = await prisma.planOrder.findUnique({ where: { mpSubscriptionId: charge.preapproval_id }, select: { id: true } });
    if (order) await applyPayment(order.id, await getPayment(token, String(charge.payment.id)));
  }
}

/** Confere o pedido direto na API — é o que libera o acesso na volta da compra mesmo se o aviso atrasar. */
export async function refreshOrder(order: Pick<PlanOrder, "id" | "mpSubscriptionId">) {
  const token = await getMercadoPagoToken();
  if (!token) return;
  if (order.mpSubscriptionId) await applySubscription(order.id, await getSubscription(token, order.mpSubscriptionId));
  else {
    const approved = (await findPaymentsOfOrder(token, order.id)).find((p) => p.status === "approved");
    if (approved) await applyPayment(order.id, approved);
  }
}
