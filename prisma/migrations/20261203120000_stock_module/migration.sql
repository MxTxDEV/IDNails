-- Módulo de estoque: saldo/mínimo/custo médio no produto + livro-razão de
-- movimentações (StockMovement). O padrão (razão imutável + saldo atualizado
-- na mesma transação + saldo nunca negativo) vem do Segundo Cérebro.
-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('ENTRY', 'EXIT', 'ADJUSTMENT', 'SALE', 'SALE_REVERSAL');
-- AlterTable
ALTER TABLE "products" ADD COLUMN     "cost_price" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "min_stock" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sku" TEXT,
ADD COLUMN     "stock_quantity" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "track_stock" BOOLEAN NOT NULL DEFAULT true;
-- CreateTable
CREATE TABLE "stock_movements" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "unit_cost" DECIMAL(10,2),
    "note" TEXT,
    "sale_id" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "stock_movements_company_id_created_at_idx" ON "stock_movements"("company_id", "created_at");
-- CreateIndex
CREATE INDEX "stock_movements_product_id_created_at_idx" ON "stock_movements"("product_id", "created_at");
-- CreateIndex
CREATE INDEX "stock_movements_sale_id_idx" ON "stock_movements"("sale_id");
-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Produtos que já existiam não tinham saldo informado: ficam SEM controle de
-- estoque para a venda no PDV continuar funcionando; o admin liga o controle
-- (e informa a entrada inicial) produto a produto. Só produtos novos nascem
-- com controle ligado (DEFAULT true acima).
UPDATE "products" SET "track_stock" = false;

-- Defesa em profundidade: a aplicação já impede, o banco garante.
ALTER TABLE "products" ADD CONSTRAINT "products_stock_quantity_non_negative" CHECK ("stock_quantity" >= 0 AND "min_stock" >= 0 AND "cost_price" >= 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_quantity_non_zero" CHECK ("quantity" <> 0 AND "balance_after" >= 0);
