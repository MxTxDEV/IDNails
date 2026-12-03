"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminContext } from "@/lib/require-admin";
import { logAudit } from "@/lib/audit";
import { applyStockMovement } from "@/lib/stock-ledger";
import { adjustmentDelta, EXIT_REASONS, StockError } from "@/lib/stock";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

const quantity = z.coerce.number().int("Use uma quantidade inteira.").positive("A quantidade deve ser maior que zero.").max(100000, "Quantidade muito alta.");
const note = z.string().trim().max(200, "Observação muito longa (máx. 200 caracteres).").optional();

const entrySchema = z.object({
  productId: z.string().min(1),
  quantity,
  unitCost: z.coerce.number().min(0, "O custo não pode ser negativo.").max(1_000_000).optional(),
  note,
});

const exitSchema = z.object({
  productId: z.string().min(1),
  quantity,
  reason: z.enum(EXIT_REASONS, { message: "Selecione o motivo da saída." }),
  note,
});

const adjustSchema = z.object({
  productId: z.string().min(1),
  countedQuantity: z.coerce.number().int("Use uma quantidade inteira.").min(0, "A contagem não pode ser negativa.").max(1_000_000),
  note: z.string().trim().min(3, "Explique o motivo do ajuste.").max(200, "Observação muito longa (máx. 200 caracteres)."),
});

export type StockEntryInput = z.input<typeof entrySchema>;
export type StockExitInput = z.input<typeof exitSchema>;
export type StockAdjustInput = z.input<typeof adjustSchema>;

/** Estoque é gestão: só ADMIN mexe (o profissional só vende pelo PDV). */
async function requireStockManager() {
  const user = await requireAdminContext();
  if (user.role !== "ADMIN") throw new StockError("Apenas administradores podem movimentar o estoque.");
  return user;
}

/** Produto precisa ser da empresa e ter controle de estoque ligado. */
async function loadTrackedProduct(companyId: string, productId: string) {
  const product = await prisma.product.findFirst({
    where: { id: productId, companyId },
    select: { id: true, name: true, trackStock: true, stockQuantity: true },
  });
  if (!product) throw new StockError("Produto não encontrado.");
  if (!product.trackStock) throw new StockError(`Ative o controle de estoque de "${product.name}" antes de movimentá-lo.`);
  return product;
}

function revalidateStock() {
  revalidatePath("/admin/stock");
  revalidatePath("/admin/products");
  revalidatePath("/admin/pdv");
  revalidatePath("/admin/dashboard");
}

/** Entrada: compra de fornecedor ou estoque inicial. O custo informado entra no custo médio. */
export async function registerStockEntryAction(input: StockEntryInput): Promise<ActionResult<{ balance: number }>> {
  try {
    const user = await requireStockManager();
    const data = entrySchema.parse(input);
    const product = await loadTrackedProduct(user.companyId, data.productId);

    const movement = await prisma.$transaction((tx) =>
      applyStockMovement(tx, {
        companyId: user.companyId,
        productId: product.id,
        type: "ENTRY",
        delta: data.quantity,
        unitCost: data.unitCost ?? null,
        note: data.note,
        userId: user.id,
      })
    );

    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "stock_entry",
      entityType: "product",
      entityId: product.id,
      metadata: { quantity: data.quantity, unitCost: data.unitCost ?? null, balanceAfter: movement.balanceAfter },
    });
    revalidateStock();
    return actionSuccess({ balance: movement.balanceAfter });
  } catch (error) {
    return actionError(error);
  }
}

/** Saída manual: uso interno, perda, vencimento, brinde. Venda NÃO passa por aqui — o PDV baixa sozinho. */
export async function registerStockExitAction(input: StockExitInput): Promise<ActionResult<{ balance: number }>> {
  try {
    const user = await requireStockManager();
    const data = exitSchema.parse(input);
    const product = await loadTrackedProduct(user.companyId, data.productId);

    const movement = await prisma.$transaction((tx) =>
      applyStockMovement(tx, {
        companyId: user.companyId,
        productId: product.id,
        type: "EXIT",
        delta: -data.quantity,
        note: data.note ? `${data.reason}: ${data.note}` : data.reason,
        userId: user.id,
      })
    );

    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "stock_exit",
      entityType: "product",
      entityId: product.id,
      metadata: { quantity: data.quantity, reason: data.reason, balanceAfter: movement.balanceAfter },
    });
    revalidateStock();
    return actionSuccess({ balance: movement.balanceAfter });
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Ajuste de inventário: o admin informa a contagem física e o sistema cria a
 * movimentação com a diferença (com sinal). O saldo nunca é sobrescrito direto.
 */
export async function adjustStockAction(input: StockAdjustInput): Promise<ActionResult<{ balance: number; delta: number }>> {
  try {
    const user = await requireStockManager();
    const data = adjustSchema.parse(input);
    await loadTrackedProduct(user.companyId, data.productId);

    const result = await prisma.$transaction(async (tx) => {
      // Relê o saldo DENTRO da transação: a diferença é calculada sobre o saldo
      // que existe agora, não sobre o que a tela mostrava quando foi aberta.
      const current = await tx.product.findFirst({
        where: { id: data.productId, companyId: user.companyId },
        select: { stockQuantity: true },
      });
      if (!current) throw new StockError("Produto não encontrado.");
      const delta = adjustmentDelta(current.stockQuantity, data.countedQuantity);
      if (delta === 0) throw new StockError("A contagem é igual ao saldo atual — nada a ajustar.");
      const movement = await applyStockMovement(tx, {
        companyId: user.companyId,
        productId: data.productId,
        type: "ADJUSTMENT",
        delta,
        note: data.note,
        userId: user.id,
      });
      return { movement, delta };
    });

    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      action: "stock_adjustment",
      entityType: "product",
      entityId: data.productId,
      metadata: { delta: result.delta, balanceAfter: result.movement.balanceAfter, note: data.note },
    });
    revalidateStock();
    return actionSuccess({ balance: result.movement.balanceAfter, delta: result.delta });
  } catch (error) {
    return actionError(error);
  }
}
