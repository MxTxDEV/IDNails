import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/require-admin";
import { getAppBaseUrl } from "@/lib/app-url";
import { MERCADO_PAGO_KEYS, getPlatformSecret } from "@/lib/platform-settings";
import { formatCurrency, formatDate, formatWhatsappDisplay } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AccessLinkButton } from "./access-link-button";
import { MercadoPagoForm } from "./mercado-pago-form";

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "danger" | "muted" }> = {
  PAID: { label: "Pago", variant: "success" },
  PENDING: { label: "Não pagou", variant: "muted" },
  CANCELED: { label: "Assinatura cancelada", variant: "danger" },
  REFUNDED: { label: "Devolvido", variant: "danger" },
};

export default async function SuperAdminSalesPage() {
  await requireSuperAdmin();
  const [token, secret, baseUrl, orders] = await Promise.all([
    getPlatformSecret(MERCADO_PAGO_KEYS.accessToken),
    getPlatformSecret(MERCADO_PAGO_KEYS.webhookSecret),
    getAppBaseUrl(),
    prisma.planOrder.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Vendas</h1>
        <p className="text-sm text-foreground-muted">Assinaturas vendidas pelo site. Quem paga ganha a conta na hora e escolhe a senha.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Mercado Pago <Badge variant={token ? "success" : "warning"}>{token ? "Conectado" : "Não conectado: os botões levam ao WhatsApp"}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <MercadoPagoForm hasToken={!!token} hasSecret={!!secret} webhookUrl={`${baseUrl ?? ""}/api/webhooks/mercadopago`} />
        </CardContent>
      </Card>

      <Card variant="solid">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Compradora</TableHead>
              <TableHead>Contato</TableHead>
              <TableHead>Plano</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Pago até</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((o) => (
              <TableRow key={o.id}>
                <TableCell>
                  <p className="font-medium text-foreground">{o.companyId ? <Link href={`/superadmin/companies/${o.companyId}`} className="hover:underline">{o.studioName}</Link> : o.studioName}</p>
                  <p className="text-xs font-normal text-foreground-muted">
                    {o.buyerName}, {formatDate(o.createdAt)}
                  </p>
                  {o.problem && <p className="mt-1 text-xs font-medium text-danger">{o.problem}</p>}
                </TableCell>
                <TableCell className="text-foreground-muted">
                  {formatWhatsappDisplay(o.whatsapp)}
                  <br />
                  {o.email}
                </TableCell>
                <TableCell className="text-foreground-muted">
                  {o.plan === "anual" ? "Anual" : "Mensal"}, {formatCurrency(o.amountCents / 100)}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS[o.status]?.variant ?? "muted"}>{STATUS[o.status]?.label ?? o.status}</Badge>
                </TableCell>
                <TableCell className="text-foreground-muted">{o.paidUntil ? formatDate(o.paidUntil) : "-"}</TableCell>
                <TableCell className="max-w-40 truncate text-xs text-foreground-muted">{o.campaign ?? "-"}</TableCell>
                <TableCell>{o.status === "PAID" && o.companyId && !o.accessUsedAt && <AccessLinkButton orderId={o.id} whatsapp={o.whatsapp} />}</TableCell>
              </TableRow>
            ))}
            {orders.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-sm text-foreground-muted">
                  Nenhuma venda ainda.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
