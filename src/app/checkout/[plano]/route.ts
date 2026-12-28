import { NextResponse, type NextRequest } from "next/server";
import { checkoutDestination, isPlanSlug } from "@/lib/plans";
import { CHECKOUT_KEYS, getPlatformSetting } from "@/lib/platform-settings";

export const dynamic = "force-dynamic";

/** Botão de compra do site → checkout do plano (link salvo em SuperAdmin > Vendas). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ plano: string }> }) {
  const { plano } = await params;
  if (!isPlanSlug(plano)) return new NextResponse(null, { status: 302, headers: { Location: "/#planos" } });

  // Quem veio de anúncio chega em "/?utm_source=…"; o navegador manda esse endereço no Referer do próprio site.
  const campaign = new URLSearchParams(request.nextUrl.searchParams);
  const referer = request.headers.get("referer");
  if (referer && URL.canParse(referer)) {
    const from = new URL(referer);
    if (from.host === request.headers.get("host")) for (const [key, value] of from.searchParams) if (!campaign.has(key)) campaign.set(key, value);
  }

  const configured = await getPlatformSetting(CHECKOUT_KEYS[plano]);
  return new NextResponse(null, {
    status: 302,
    headers: { Location: checkoutDestination(plano, configured, campaign), "Cache-Control": "no-store" },
  });
}
