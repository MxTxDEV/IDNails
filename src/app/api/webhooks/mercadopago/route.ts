import { NextResponse, type NextRequest } from "next/server";
import { isValidSignature } from "@/lib/mercado-pago-rules";
import { MERCADO_PAGO_KEYS, getPlatformSecret } from "@/lib/platform-settings";
import { handleMercadoPagoEvent } from "@/lib/plan-orders";

export const dynamic = "force-dynamic";

/** Avisos do Mercado Pago (pagamentos e assinaturas). Erro aqui responde 500 e o Mercado Pago tenta de novo. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const query = request.nextUrl.searchParams;
  const id = query.get("data.id") ?? (body?.data?.id != null ? String(body.data.id) : null);
  const type = query.get("type") ?? body?.type;
  // Formato antigo de aviso (topic=…): o mesmo evento também chega no formato novo.
  if (!id || typeof type !== "string") return NextResponse.json({ ignored: true });

  const secret = await getPlatformSecret(MERCADO_PAGO_KEYS.webhookSecret);
  if (secret && !isValidSignature({ signature: request.headers.get("x-signature"), requestId: request.headers.get("x-request-id"), dataId: id, secret })) {
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  }

  try {
    await handleMercadoPagoEvent(type, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    // "Item não existe" é o botão de teste do painel deles: não adianta repetir.
    if (error instanceof Error && "status" in error && error.status === 404) return NextResponse.json({ ignored: true });
    console.error("[mercado-pago] falha ao tratar aviso:", error);
    return NextResponse.json({ error: "tente de novo" }, { status: 500 });
  }
}
