import { createHmac, timingSafeEqual } from "crypto";

/** Regras puras do Mercado Pago (sem rede nem banco): assinatura do aviso e o que cada resposta significa. */

/** Confere o cabeçalho `x-signature` (ts=…,v1=…): HMAC-SHA256 de "id:…;request-id:…;ts:…;", omitindo o que faltar. */
export function isValidSignature(params: { signature: string | null; requestId: string | null; dataId: string | null; secret: string }): boolean {
  if (!params.signature) return false;
  const parts = new Map(
    params.signature.split(",").map((part) => {
      const i = part.indexOf("=");
      return [part.slice(0, i).trim(), part.slice(i + 1).trim()] as const;
    })
  );
  const ts = parts.get("ts");
  const received = parts.get("v1");
  if (!ts || !received) return false;
  const manifest = [params.dataId && `id:${params.dataId.toLowerCase()}`, params.requestId && `request-id:${params.requestId}`, `ts:${ts}`].filter(Boolean).join(";") + ";";
  const expected = createHmac("sha256", params.secret).update(manifest).digest("hex");
  return expected.length === received.length && timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

export type MpPayment = {
  id: number | string;
  status: string;
  transaction_amount?: number;
  currency_id?: string;
  external_reference?: string | null;
  date_approved?: string | null;
};

export type MpSubscription = { id: string; status: string; external_reference?: string | null; init_point?: string };

/** O pagamento quita o pedido? Só se aprovado, em reais e no valor cobrado (nunca confia em valor menor). */
export function paymentOutcome(payment: MpPayment, amountCents: number): "PAID" | "REFUNDED" | null {
  if (payment.status === "refunded" || payment.status === "charged_back") return "REFUNDED";
  if (payment.status !== "approved" || payment.currency_id !== "BRL") return null;
  return Math.round((payment.transaction_amount ?? 0) * 100) >= amountCents ? "PAID" : null;
}

/** Soma meses sem pular mês curto (31/01 + 1 mês = 28/02). */
export function addMonths(date: Date, months: number): Date {
  const out = new Date(date);
  const day = out.getUTCDate();
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() + months);
  out.setUTCDate(Math.min(day, new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate()));
  return out;
}
