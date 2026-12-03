import "server-only";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/serialize";
import { stockStatus, stockValue, type StockStatus } from "@/lib/stock";

export type StockRow = {
  id: string;
  name: string;
  sku: string | null;
  active: boolean;
  trackStock: boolean;
  stockQuantity: number;
  minStock: number;
  costPrice: number;
  price: number;
  value: number;
  status: StockStatus;
};

/** Produtos com situação do saldo + indicadores do topo da tela de estoque. */
export async function getStockOverview(companyId: string) {
  const products = await prisma.product.findMany({ where: { companyId }, orderBy: { name: "asc" } });

  const rows: StockRow[] = products.map((p) => {
    const costPrice = toNumber(p.costPrice);
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      active: p.active,
      trackStock: p.trackStock,
      stockQuantity: p.stockQuantity,
      minStock: p.minStock,
      costPrice,
      price: toNumber(p.price),
      value: p.trackStock ? stockValue(p.stockQuantity, costPrice) : 0,
      status: stockStatus(p),
    };
  });

  // Produto inativo não entra nos alertas (já saiu do catálogo), mas o valor
  // parado dele continua contando — o dinheiro ainda está na prateleira.
  const tracked = rows.filter((r) => r.trackStock);
  const kpis = {
    trackedCount: tracked.length,
    totalUnits: tracked.reduce((sum, r) => sum + r.stockQuantity, 0),
    totalValue: tracked.reduce((sum, r) => sum + r.value, 0),
    lowCount: tracked.filter((r) => r.active && r.status === "low").length,
    outCount: tracked.filter((r) => r.active && r.status === "out").length,
  };

  return { rows, kpis };
}

export type StockMovementRow = {
  id: string;
  productId: string;
  productName: string;
  type: "ENTRY" | "EXIT" | "ADJUSTMENT" | "SALE" | "SALE_REVERSAL";
  quantity: number;
  balanceAfter: number;
  unitCost: number | null;
  note: string | null;
  userName: string | null;
  createdAt: string;
};

/** Histórico do razão, mais recente primeiro — de um produto ou de toda a empresa. */
export async function listStockMovements(companyId: string, opts: { productId?: string; limit?: number } = {}): Promise<StockMovementRow[]> {
  const movements = await prisma.stockMovement.findMany({
    where: { companyId, ...(opts.productId ? { productId: opts.productId } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit ?? 50,
    include: { product: { select: { name: true } }, createdBy: { select: { name: true } } },
  });
  return movements.map((m) => ({
    id: m.id,
    productId: m.productId,
    productName: m.product.name,
    type: m.type,
    quantity: m.quantity,
    balanceAfter: m.balanceAfter,
    unitCost: m.unitCost === null ? null : toNumber(m.unitCost),
    note: m.note,
    userName: m.createdBy?.name ?? null,
    createdAt: m.createdAt.toISOString(),
  }));
}

/** Quantos produtos ativos estão com estoque baixo ou zerado (selo no menu / alerta do dashboard). */
export async function countStockAlerts(companyId: string) {
  const rows = await prisma.$queryRaw<{ out: bigint; low: bigint }[]>`
    SELECT
      COUNT(*) FILTER (WHERE stock_quantity <= 0) AS out,
      COUNT(*) FILTER (WHERE stock_quantity > 0 AND min_stock > 0 AND stock_quantity <= min_stock) AS low
    FROM "products"
    WHERE company_id = ${companyId} AND active = true AND track_stock = true`;
  return { out: Number(rows[0]?.out ?? 0), low: Number(rows[0]?.low ?? 0) };
}
