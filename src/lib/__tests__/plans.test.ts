import { describe, expect, it } from "vitest";
import { checkoutDestination, isPlanSlug, PLANS } from "../plans";

const cents = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);

describe("planos do site", () => {
  it("cada plano leva ao próprio checkout, com os parâmetros da campanha", () => {
    expect(checkoutDestination("anual", "https://pay.exemplo.com/abc?off=1", new URLSearchParams("utm_source=insta&off=2"))).toBe("https://pay.exemplo.com/abc?off=1&utm_source=insta");
  });

  it("sem checkout configurado vai para o WhatsApp dizendo o plano", () => {
    const url = checkoutDestination("mensal", null, new URLSearchParams());
    expect(url).toContain("https://wa.me/");
    expect(decodeURIComponent(url)).toContain("plano mensal");
  });

  it("os valores anunciados batem entre si", () => {
    expect(PLANS.anual.billing).toContain("358,80");
    expect(cents(PLANS.anual.monthly) * 12).toBe(35880);
    expect((cents(PLANS.mensal.monthly) - cents(PLANS.anual.monthly)) * 12).toBe(12000);
  });

  it("só aceita planos que existem", () => {
    expect(isPlanSlug("anual")).toBe(true);
    expect(isPlanSlug("toString")).toBe(false);
  });
});
