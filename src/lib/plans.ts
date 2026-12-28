/** Planos vendidos no site. Preço e texto mudam só aqui; a conexão com o Mercado Pago fica em SuperAdmin > Vendas. */
export const PLANS = {
  anual: {
    slug: "anual",
    name: "Anual",
    monthly: "29,90",
    /** O que é cobrado de cada vez, em centavos. */
    chargeCents: 35_880,
    months: 12,
    billing: "Cobrado uma vez por ano: R$ 358,80",
    saving: "Economize R$ 120 no ano",
    checkoutHref: "/checkout/anual",
  },
  mensal: {
    slug: "mensal",
    name: "Mensal",
    monthly: "39,90",
    chargeCents: 3_990,
    months: 1,
    billing: "Cobrado todo mês",
    saving: null,
    checkoutHref: "/checkout/mensal",
  },
} as const;

export type PlanSlug = keyof typeof PLANS;
export const isPlanSlug = (value: string): value is PlanSlug => Object.hasOwn(PLANS, value);

const SALES_WHATSAPP_NUMBER = "5531997184670";
export const whatsappLink = (message: string) => `https://wa.me/${SALES_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

/** Sem o Mercado Pago conectado, o botão de compra cai aqui já com o plano escolhido, para não perder a venda. */
export const planWhatsappLink = (plan: PlanSlug) => whatsappLink(`Olá! Quero assinar o IDNails no plano ${PLANS[plan].name.toLowerCase()}.`);
