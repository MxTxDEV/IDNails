import "server-only";
import { MERCADO_PAGO_KEYS, getPlatformSecret } from "@/lib/platform-settings";
import { PLANS, type PlanSlug } from "@/lib/plans";
import type { MpPayment, MpSubscription } from "@/lib/mercado-pago-rules";

/** Chamadas à API do Mercado Pago. O cliente paga na página deles: nenhum dado de cartão passa por aqui. */

// Só muda em teste automatizado, para apontar para um servidor falso.
const API = process.env.MERCADO_PAGO_API_URL ?? "https://api.mercadopago.com";

export const getMercadoPagoToken = () => getPlatformSecret(MERCADO_PAGO_KEYS.accessToken);

async function call<T>(token: string, path: string, init?: { body: unknown; idempotencyKey: string }): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: init ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init ? { "Content-Type": "application/json", "X-Idempotency-Key": init.idempotencyKey } : {}),
    },
    body: init ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(`[mercado-pago] ${path.split("?")[0]} respondeu ${response.status}: ${data?.message ?? "sem detalhe"}`);
    throw new MercadoPagoError(response.status);
  }
  return data as T;
}

export class MercadoPagoError extends Error {
  constructor(readonly status: number) {
    super("Não conseguimos falar com o Mercado Pago agora. Tente de novo em instantes.");
  }
}

/** Valida o token e devolve o nome da conta que vai receber, para conferência na tela. */
export async function checkAccessToken(token: string): Promise<string> {
  try {
    const me = await call<{ nickname?: string; email?: string }>(token, "/users/me");
    return me.nickname ?? me.email ?? "conta sem nome";
  } catch (error) {
    if (error instanceof MercadoPagoError && (error.status === 401 || error.status === 403)) throw new Error("O Mercado Pago não aceitou este Access Token. Copie de novo e confira se é o de produção.");
    throw error;
  }
}

type CheckoutOrder = { id: string; plan: PlanSlug; buyerName: string; email: string };

/**
 * Abre a cobrança e devolve o endereço da página de pagamento.
 *  • anual: pagamento único (Pix, cartão parcelado ou boleto);
 *  • mensal: assinatura com renovação automática no cartão.
 */
export async function createCheckout(token: string, order: CheckoutOrder, baseUrl: string, returnUrl: string): Promise<{ url: string; subscriptionId: string | null }> {
  const plan = PLANS[order.plan];
  const title = `IDNails, plano ${plan.name.toLowerCase()}`;
  const amount = plan.chargeCents / 100;

  if (order.plan === "mensal") {
    const subscription = await call<MpSubscription>(token, "/preapproval", {
      idempotencyKey: order.id,
      body: {
        reason: title,
        external_reference: order.id,
        payer_email: order.email,
        auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: amount, currency_id: "BRL" },
        back_url: returnUrl,
        status: "pending",
      },
    });
    if (!subscription.init_point) throw new MercadoPagoError(502);
    return { url: subscription.init_point, subscriptionId: subscription.id };
  }

  const preference = await call<{ init_point?: string }>(token, "/checkout/preferences", {
    idempotencyKey: order.id,
    body: {
      items: [{ id: `idnails-${order.plan}`, title, quantity: 1, unit_price: amount, currency_id: "BRL" }],
      payer: { name: order.buyerName, email: order.email },
      external_reference: order.id,
      back_urls: { success: returnUrl, pending: returnUrl, failure: returnUrl },
      // O Mercado Pago só aceita o retorno automático com endereço https.
      ...(returnUrl.startsWith("https://") ? { auto_return: "approved", notification_url: `${baseUrl}/api/webhooks/mercadopago` } : {}),
      statement_descriptor: "IDNAILS",
      payment_methods: { installments: 12 },
    },
  });
  if (!preference.init_point) throw new MercadoPagoError(502);
  return { url: preference.init_point, subscriptionId: null };
}

export const getPayment = (token: string, id: string) => call<MpPayment>(token, `/v1/payments/${encodeURIComponent(id)}`);
export const getSubscription = (token: string, id: string) => call<MpSubscription>(token, `/preapproval/${encodeURIComponent(id)}`);

/** Cobrança de uma assinatura → assinatura e pagamento a que ela se refere. */
export const getSubscriptionCharge = (token: string, id: string) =>
  call<{ preapproval_id?: string; payment?: { id?: number | string } }>(token, `/authorized_payments/${encodeURIComponent(id)}`);

export async function findPaymentsOfOrder(token: string, orderId: string): Promise<MpPayment[]> {
  const found = await call<{ results?: MpPayment[] }>(token, `/v1/payments/search?sort=date_created&criteria=desc&external_reference=${encodeURIComponent(orderId)}`);
  return found.results ?? [];
}
