import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getMercadoPagoToken } from "@/lib/mercado-pago";
import { PLANS, isPlanSlug, planWhatsappLink } from "@/lib/plans";
import { CheckoutForm } from "./checkout-form";

export const dynamic = "force-dynamic";

/** Quem veio de anúncio chega em "/?utm_source=…"; o navegador manda esse endereço no Referer do próprio site. */
async function campaignFrom(query: Record<string, string | string[] | undefined>) {
  const campaign = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (typeof value === "string") campaign.set(key, value);
  const h = await headers();
  const referer = h.get("referer");
  if (campaign.size === 0 && referer && URL.canParse(referer) && new URL(referer).host === h.get("host")) return new URL(referer).search.slice(1, 501);
  return campaign.toString().slice(0, 500);
}

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ plano: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { plano } = await params;
  if (!isPlanSlug(plano)) notFound();
  if (!(await getMercadoPagoToken())) redirect(planWhatsappLink(plano));
  const plan = PLANS[plano];

  return (
    <>
      <h1 className="font-display text-3xl font-bold leading-tight">Plano {plan.name.toLowerCase()}</h1>
      <p className="mt-1 text-lg">
        <strong className="font-display">R$ {plan.monthly}/mês</strong> <span className="block text-base text-[var(--ic-muted)]">{plan.billing}</span>
      </p>
      <CheckoutForm plan={plano} campaign={await campaignFrom(await searchParams)} />
    </>
  );
}
