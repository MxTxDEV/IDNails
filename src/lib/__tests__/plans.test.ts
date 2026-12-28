import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import { addMonths, isValidSignature, paymentOutcome } from "../mercado-pago-rules";
import { isPlanSlug, PLANS, planWhatsappLink } from "../plans";

const cents = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);

describe("planos do site", () => {
  it("o valor cobrado é o anunciado", () => {
    for (const plan of Object.values(PLANS)) expect(plan.chargeCents).toBe(cents(plan.monthly) * plan.months);
    expect(PLANS.anual.billing).toContain("358,80");
    expect((cents(PLANS.mensal.monthly) - cents(PLANS.anual.monthly)) * 12).toBe(12_000);
  });

  it("só aceita planos que existem, e o WhatsApp de reserva diz qual é", () => {
    expect(isPlanSlug("anual")).toBe(true);
    expect(isPlanSlug("toString")).toBe(false);
    expect(decodeURIComponent(planWhatsappLink("mensal"))).toContain("plano mensal");
  });
});

describe("Mercado Pago", () => {
  const secret = "segredo";
  const sign = (manifest: string) => createHmac("sha256", secret).update(manifest).digest("hex");

  it("aceita a assinatura certa e recusa as outras", () => {
    const ok = { signature: `ts=170,v1=${sign("id:abc1;request-id:r1;ts:170;")}`, requestId: "r1", dataId: "ABC1", secret };
    expect(isValidSignature(ok)).toBe(true);
    expect(isValidSignature({ ...ok, dataId: "outro" })).toBe(false);
    expect(isValidSignature({ ...ok, secret: "errado" })).toBe(false);
    expect(isValidSignature({ ...ok, signature: null })).toBe(false);
    expect(isValidSignature({ ...ok, signature: "v1=abc" })).toBe(false);
    expect(isValidSignature({ ...ok, requestId: null, signature: `ts=170,v1=${sign("id:abc1;ts:170;")}` })).toBe(true);
  });

  it("só libera pagamento aprovado, em reais e no valor cheio", () => {
    const p = { id: 1, status: "approved", currency_id: "BRL", transaction_amount: 358.8 };
    expect(paymentOutcome(p, 35_880)).toBe("PAID");
    expect(paymentOutcome({ ...p, transaction_amount: 1 }, 35_880)).toBeNull();
    expect(paymentOutcome({ ...p, currency_id: "ARS" }, 35_880)).toBeNull();
    expect(paymentOutcome({ ...p, status: "in_process" }, 35_880)).toBeNull();
    expect(paymentOutcome({ ...p, status: "refunded" }, 35_880)).toBe("REFUNDED");
  });

  it("soma meses respeitando o mês curto", () => {
    expect(addMonths(new Date("2027-01-31T10:00:00Z"), 1).toISOString()).toBe("2027-02-28T10:00:00.000Z");
    expect(addMonths(new Date("2026-12-28T10:00:00Z"), 12).toISOString()).toBe("2027-12-28T10:00:00.000Z");
  });
});
