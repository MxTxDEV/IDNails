/** Planos vendidos no site. Preço e texto mudam só aqui; o link de cada checkout fica em SuperAdmin > Vendas. */
export const PLANS = {
  anual: {
    slug: "anual",
    name: "Anual",
    monthly: "29,90",
    billing: "Cobrado uma vez por ano: R$ 358,80",
    saving: "Economize R$ 120 no ano",
    checkoutHref: "/checkout/anual",
  },
  mensal: {
    slug: "mensal",
    name: "Mensal",
    monthly: "39,90",
    billing: "Cobrado todo mês",
    saving: null,
    checkoutHref: "/checkout/mensal",
  },
} as const;

export type PlanSlug = keyof typeof PLANS;
export const isPlanSlug = (value: string): value is PlanSlug => Object.hasOwn(PLANS, value);

const SALES_WHATSAPP_NUMBER = "5531997184670";
export const whatsappLink = (message: string) => `https://wa.me/${SALES_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

/**
 * Para onde vai o botão de compra: o checkout configurado, levando junto os parâmetros da campanha (utm_*, etc.).
 * Enquanto o link não foi configurado, cai no WhatsApp de vendas já com o plano escolhido, para não perder a venda.
 */
export function checkoutDestination(plan: PlanSlug, configuredUrl: string | null, incoming: URLSearchParams): string {
  if (!configuredUrl) return whatsappLink(`Olá! Quero assinar o IDNails no plano ${PLANS[plan].name.toLowerCase()}.`);
  const url = new URL(configuredUrl);
  for (const [key, value] of incoming) if (!url.searchParams.has(key)) url.searchParams.set(key, value);
  return url.toString();
}
