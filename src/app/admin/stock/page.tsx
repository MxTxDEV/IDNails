import { AlertTriangle, Boxes, PackageX, Wallet } from "lucide-react";
import { requireAdminOnly } from "@/lib/require-admin";
import { getStockOverview, listStockMovements } from "@/lib/data/stock";
import { formatCurrency } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StockClient } from "./stock-client";
import { MovementTable } from "./movement-table";

export default async function StockPage({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const user = await requireAdminOnly();
  const { filtro } = await searchParams;
  const initialFilter = filtro === "zerado" ? "OUT" : filtro === "baixo" ? "ATTENTION" : "ALL";
  const [{ rows, kpis }, recent] = await Promise.all([getStockOverview(user.companyId), listStockMovements(user.companyId, { limit: 15 })]);

  const cards = [
    { label: "Unidades em estoque", value: kpis.totalUnits.toLocaleString("pt-BR"), hint: `${kpis.trackedCount} produto(s) controlado(s)`, icon: Boxes, tone: "text-secondary-light" },
    { label: "Valor em estoque", value: formatCurrency(kpis.totalValue), hint: "saldo × custo médio", icon: Wallet, tone: "text-accent-light" },
    { label: "Estoque baixo", value: String(kpis.lowCount), hint: "no mínimo ou abaixo", icon: AlertTriangle, tone: kpis.lowCount > 0 ? "text-warning" : "text-foreground-muted" },
    { label: "Sem estoque", value: String(kpis.outCount), hint: "não vendem no PDV", icon: PackageX, tone: kpis.outCount > 0 ? "text-danger" : "text-foreground-muted" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Estoque</h1>
        <p className="text-sm text-foreground-muted">
          Saldo dos produtos, entradas, saídas e inventário. O PDV baixa o estoque a cada venda e devolve quando ela é cancelada.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-foreground-muted">{c.label}</p>
                <c.icon className={`h-4 w-4 ${c.tone}`} />
              </div>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{c.value}</p>
              <p className="text-xs text-foreground-muted">{c.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <StockClient rows={rows} initialFilter={initialFilter} />

      {recent.length > 0 && (
        <Card variant="solid">
          <CardHeader>
            <CardTitle className="text-base">Últimas movimentações</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <MovementTable movements={recent} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
