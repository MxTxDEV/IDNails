import { notFound } from "next/navigation";
import { requireAdminOnly } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";
import { listStockMovements } from "@/lib/data/stock";
import { STOCK_STATUS_LABEL, stockStatus, stockValue } from "@/lib/stock";
import { toNumber } from "@/lib/serialize";
import { formatCurrency } from "@/lib/utils";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { History } from "lucide-react";
import { MovementTable } from "../movement-table";

export default async function ProductStockPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminOnly();
  const { id } = await params;
  const product = await prisma.product.findFirst({ where: { id, companyId: user.companyId } });
  if (!product) notFound();

  const movements = await listStockMovements(user.companyId, { productId: id, limit: 200 });
  const status = stockStatus(product);
  const cost = toNumber(product.costPrice);

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Estoque", href: "/admin/stock" }, { label: product.name }]} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-foreground">{product.name}</h1>
        <Badge variant={status === "ok" ? "success" : status === "low" ? "warning" : status === "out" ? "danger" : "muted"}>
          {STOCK_STATUS_LABEL[status]}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Saldo atual", value: product.trackStock ? String(product.stockQuantity) : "—" },
          { label: "Estoque mínimo", value: product.trackStock && product.minStock > 0 ? String(product.minStock) : "—" },
          { label: "Custo médio", value: cost > 0 ? formatCurrency(cost) : "—" },
          { label: "Valor em estoque", value: product.trackStock ? formatCurrency(stockValue(product.stockQuantity, cost)) : "—" },
        ].map((c) => (
          <Card key={c.label}>
            <CardContent className="p-4">
              <p className="text-xs text-foreground-muted">{c.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{c.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card variant="solid">
        {movements.length === 0 ? (
          <EmptyState icon={History} title="Sem movimentações ainda" description="Entradas, saídas, ajustes e vendas deste produto aparecem aqui." />
        ) : (
          <MovementTable movements={movements} showProduct={false} />
        )}
      </Card>
    </div>
  );
}
