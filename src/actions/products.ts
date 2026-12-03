"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminContext } from "@/lib/require-admin";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";
import { applyStockMovement } from "@/lib/stock-ledger";

const productSchema = z.object({
  name: z.string().min(2, "Informe o nome do produto."),
  price: z.coerce.number().positive("O preço deve ser maior que zero."),
  sku: z.string().trim().max(60, "Código muito longo.").optional(),
  minStock: z.coerce.number().int("Use um número inteiro.").min(0, "O mínimo não pode ser negativo.").max(1_000_000).default(0),
  trackStock: z.boolean(),
});

// Só na criação: o saldo inicial entra como uma ENTRADA no livro-razão
// (nunca como número solto no produto), com o custo unitário informado.
const initialStockSchema = z.object({
  initialStock: z.coerce.number().int("Use um número inteiro.").min(0, "O estoque inicial não pode ser negativo.").max(1_000_000).default(0),
  unitCost: z.coerce.number().min(0, "O custo não pode ser negativo.").max(1_000_000).optional(),
});

function readProductForm(formData: FormData) {
  const text = (key: string) => {
    const v = formData.get(key);
    return typeof v === "string" && v.trim() !== "" ? v : undefined;
  };
  return productSchema.parse({
    name: formData.get("name"),
    price: formData.get("price"),
    sku: text("sku"),
    minStock: text("minStock"),
    trackStock: formData.get("trackStock") === "on",
  });
}

export async function createProductAction(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    const data = readProductForm(formData);
    const initial = initialStockSchema.parse({
      initialStock: formData.get("initialStock") || undefined,
      unitCost: formData.get("unitCost") || undefined,
    });
    if (initial.initialStock > 0 && user.role !== "ADMIN") {
      return actionError(new Error("Apenas administradores podem informar estoque inicial."));
    }
    if (initial.initialStock > 0 && !data.trackStock) {
      return actionError(new Error("Para informar estoque inicial, deixe o controle de estoque ligado."));
    }

    await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: { ...data, sku: data.sku ?? null, companyId: user.companyId },
      });
      if (initial.initialStock > 0) {
        await applyStockMovement(tx, {
          companyId: user.companyId,
          productId: product.id,
          type: "ENTRY",
          delta: initial.initialStock,
          unitCost: initial.unitCost ?? null,
          note: "Estoque inicial",
          userId: user.id,
        });
      }
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/admin/products");
  revalidatePath("/admin/stock");
  revalidatePath("/admin/pdv");
  redirect("/admin/products");
}

export async function updateProductAction(
  id: string,
  _prev: ActionResult | undefined,
  formData: FormData
): Promise<ActionResult> {
  try {
    const user = await requireAdminContext();
    const data = readProductForm(formData);

    // Saldo e custo médio NÃO são editáveis aqui — só mudam por movimentação
    // (entrada, saída, ajuste ou venda), pra o histórico sempre explicar o saldo.
    const result = await prisma.product.updateMany({
      where: { id, companyId: user.companyId },
      data: { ...data, sku: data.sku ?? null },
    });
    if (result.count === 0) return actionError(new Error("Produto não encontrado."));
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/admin/products");
  revalidatePath("/admin/stock");
  revalidatePath("/admin/pdv");
  return actionSuccess();
}

export async function toggleProductActiveAction(id: string, active: boolean) {
  const user = await requireAdminContext();
  await prisma.product.updateMany({ where: { id, companyId: user.companyId }, data: { active } });
  revalidatePath("/admin/products");
}
