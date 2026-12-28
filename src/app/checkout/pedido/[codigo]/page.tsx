import Link from "next/link";
import { notFound } from "next/navigation";
import { findOrderByToken, refreshOrder } from "@/lib/plan-orders";
import { PLANS, isPlanSlug, whatsappLink } from "@/lib/plans";
import { PasswordForm } from "./password-form";
import { WaitingPayment } from "./waiting-payment";

export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer" as const };

/** Volta do Mercado Pago: mostra se o pagamento caiu e, quando cai, deixa escolher a senha e entrar. */
export default async function OrderPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  let order = await findOrderByToken(codigo);
  if (!order || !isPlanSlug(order.plan)) notFound();

  if (order.status === "PENDING") {
    await refreshOrder(order).catch((error) => console.error("[checkout] não deu para conferir o pedido agora:", error));
    order = (await findOrderByToken(codigo)) ?? order;
  }

  const help = (
    <a href={whatsappLink(`Olá! Preciso de ajuda com a minha compra do IDNails (e-mail ${order.email}).`)} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--ic-red)] underline underline-offset-4">
      Falar no WhatsApp
    </a>
  );
  const title = "font-display text-3xl font-bold leading-tight";
  const text = "mt-2 text-lg leading-relaxed text-[var(--ic-muted)]";

  if (order.status === "PENDING") {
    return (
      <>
        <h1 className={title}>Aguardando o pagamento</h1>
        <p className={text}>Assim que o Mercado Pago confirmar, esta página libera o seu acesso. Pix costuma cair em segundos; boleto leva até 2 dias úteis.</p>
        <WaitingPayment retryHref={PLANS[order.plan as keyof typeof PLANS].checkoutHref} />
        <p className="mt-6 text-[15px] text-[var(--ic-muted)]">Guarde este endereço: é por ele que você entra depois. {help}</p>
      </>
    );
  }
  if (order.status !== "PAID" || !order.companyId) {
    return (
      <>
        <h1 className={title}>{order.status === "PAID" ? "Pagamento recebido" : "Este pedido foi cancelado"}</h1>
        <p className={text}>{order.status === "PAID" ? "Falta um ajuste nosso para liberar a sua conta. Chame a gente que resolvemos na hora." : "O pagamento foi devolvido ou a assinatura foi encerrada."}</p>
        <p className="mt-6">{help}</p>
      </>
    );
  }
  if (order.accessUsedAt) {
    return (
      <>
        <h1 className={title}>Sua conta já está pronta</h1>
        <p className={text}>Entre com {order.email} e a senha que você criou.</p>
        <Link href="/login" className="mt-6 flex h-14 items-center justify-center rounded-2xl bg-[var(--ic-red)] text-lg font-semibold text-white">
          Entrar
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className={title}>Pagamento confirmado. Crie a sua senha.</h1>
      <p className={text}>
        A conta do {order.studioName} está pronta. O seu login é <strong className="text-[var(--ic-white)]">{order.email}</strong>.
      </p>
      <PasswordForm code={codigo} email={order.email} />
    </>
  );
}
