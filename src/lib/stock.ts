/**
 * Regras puras do estoque (sem banco, sem React) — testadas em
 * src/lib/__tests__/stock.test.ts. A parte transacional está em stock-ledger.ts.
 */

export type StockMovementKind = "ENTRY" | "EXIT" | "ADJUSTMENT" | "SALE" | "SALE_REVERSAL";

export const STOCK_MOVEMENT_LABEL: Record<StockMovementKind, string> = {
  ENTRY: "Entrada",
  EXIT: "Saída",
  ADJUSTMENT: "Ajuste de inventário",
  SALE: "Venda (PDV)",
  SALE_REVERSAL: "Venda cancelada",
};

export const EXIT_REASONS = ["Uso interno", "Perda ou quebra", "Produto vencido", "Brinde ou cortesia", "Outro"] as const;

/** Erro de regra de estoque — a mensagem já é pensada pra aparecer na tela. */
export class StockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockError";
  }
}

export type StockStatus = "untracked" | "out" | "low" | "ok";

/**
 * Situação do saldo: "sem controle" (não baixa no PDV), "sem estoque" (zerado),
 * "baixo" (saldo ≤ mínimo configurado) ou "ok". Mínimo 0 = sem alerta de baixo:
 * só avisa quando zera.
 */
export function stockStatus(p: { trackStock: boolean; stockQuantity: number; minStock: number }): StockStatus {
  if (!p.trackStock) return "untracked";
  if (p.stockQuantity <= 0) return "out";
  if (p.minStock > 0 && p.stockQuantity <= p.minStock) return "low";
  return "ok";
}

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  untracked: "Sem controle",
  out: "Sem estoque",
  low: "Estoque baixo",
  ok: "Em estoque",
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Custo médio ponderado após uma entrada:
 *   (saldo × custo atual + entrada × custo da entrada) / (saldo + entrada)
 * Saldo zerado → o custo médio vira o custo da entrada (o custo antigo não
 * representa mais nada na prateleira). Sem custo informado, mantém o atual.
 */
export function movingAverageCost(
  currentQty: number,
  currentCost: number,
  entryQty: number,
  entryUnitCost: number | null | undefined
): number {
  if (entryUnitCost === null || entryUnitCost === undefined) return round2(currentCost);
  if (entryQty <= 0) return round2(currentCost);
  if (currentQty <= 0) return round2(entryUnitCost);
  return round2((currentQty * currentCost + entryQty * entryUnitCost) / (currentQty + entryQty));
}

/** Valor parado em estoque (saldo × custo médio), em reais com 2 casas. */
export function stockValue(quantity: number, costPrice: number): number {
  return round2(Math.max(0, quantity) * costPrice);
}

/**
 * Soma a quantidade pedida por produto. O carrinho do cliente já agrupa, mas
 * o servidor nunca confia nisso: duas linhas do mesmo produto precisam ser
 * validadas contra o saldo como UMA só (senão 2 × 3 passaria num saldo de 5).
 */
export function groupProductDemand(items: { type: string; id: string; quantity: number }[]): Map<string, number> {
  const demand = new Map<string, number>();
  for (const item of items) {
    if (item.type !== "PRODUCT") continue;
    demand.set(item.id, (demand.get(item.id) ?? 0) + item.quantity);
  }
  return demand;
}

/** Diferença (com sinal) pra levar o saldo atual até a contagem física. */
export function adjustmentDelta(currentQty: number, countedQty: number): number {
  return countedQty - currentQty;
}

/** Texto do saldo no PDV/lista: "3 un." */
export function formatQuantity(n: number): string {
  return `${n.toLocaleString("pt-BR")} un.`;
}
