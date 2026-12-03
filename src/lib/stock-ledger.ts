import "server-only";
import { Prisma, type StockMovementType } from "@prisma/client";
import { movingAverageCost, StockError } from "@/lib/stock";

type Tx = Prisma.TransactionClient;

/**
 * Único ponto que mexe no saldo de um produto. Cria a linha do livro-razão e
 * atualiza Product.stockQuantity (e o custo médio, nas entradas) na MESMA
 * transação — quem chama passa o `tx` da transação maior (venda, cancelamento,
 * ajuste), então a venda e a baixa de estoque nascem ou falham juntas.
 *
 * Regras (ver nota "Estoque do IDNails" no Segundo Cérebro):
 * - `delta` tem sinal: + entra, − sai; nunca zero.
 * - O saldo nunca fica negativo: sai pedindo mais do que existe → StockError.
 * - A linha do produto é travada (FOR UPDATE) antes de ler o saldo, então
 *   duas vendas simultâneas do último item não passam as duas.
 * - Movimentação nunca é editada nem apagada: erro se corrige com estorno/ajuste.
 */
export async function applyStockMovement(
  tx: Tx,
  params: {
    companyId: string;
    productId: string;
    type: StockMovementType;
    delta: number;
    unitCost?: number | null;
    note?: string | null;
    saleId?: string | null;
    userId?: string | null;
  }
) {
  const { companyId, productId, type, delta } = params;
  if (!Number.isInteger(delta) || delta === 0) throw new StockError("Quantidade inválida para a movimentação de estoque.");

  await tx.$queryRaw`SELECT id FROM "products" WHERE id = ${productId} AND company_id = ${companyId} FOR UPDATE`;
  const product = await tx.product.findFirst({
    where: { id: productId, companyId },
    select: { id: true, name: true, stockQuantity: true, costPrice: true },
  });
  if (!product) throw new StockError("Produto não encontrado.");

  const balanceAfter = product.stockQuantity + delta;
  if (balanceAfter < 0) {
    throw new StockError(
      `Estoque insuficiente de "${product.name}": disponível ${product.stockQuantity}, pedido ${Math.abs(delta)}.`
    );
  }

  const costPrice =
    type === "ENTRY"
      ? movingAverageCost(product.stockQuantity, Number(product.costPrice), delta, params.unitCost)
      : Number(product.costPrice);

  await tx.product.update({
    where: { id: productId },
    data: { stockQuantity: balanceAfter, costPrice },
  });

  return tx.stockMovement.create({
    data: {
      companyId,
      productId,
      type,
      quantity: delta,
      balanceAfter,
      unitCost: type === "ENTRY" && params.unitCost != null ? params.unitCost : null,
      note: params.note?.trim() || null,
      saleId: params.saleId ?? null,
      createdByUserId: params.userId ?? null,
    },
  });
}
