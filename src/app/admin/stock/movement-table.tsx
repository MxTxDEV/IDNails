import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, RotateCcw, ShoppingCart } from "lucide-react";
import { STOCK_MOVEMENT_LABEL } from "@/lib/stock";
import type { StockMovementRow } from "@/lib/data/stock";
import { formatCurrency, formatDate, formatTime, cn } from "@/lib/utils";
import { shopNow } from "@/lib/shop-time";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const ICON = {
  ENTRY: ArrowDownToLine,
  EXIT: ArrowUpFromLine,
  ADJUSTMENT: ClipboardCheck,
  SALE: ShoppingCart,
  SALE_REVERSAL: RotateCcw,
} as const;

/** Histórico do livro-razão. `showProduct=false` na página de um produto só. */
export function MovementTable({ movements, showProduct = true }: { movements: StockMovementRow[]; showProduct?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Quando</TableHead>
          {showProduct && <TableHead>Produto</TableHead>}
          <TableHead>Tipo</TableHead>
          <TableHead className="text-right">Qtd.</TableHead>
          <TableHead className="text-right">Saldo depois</TableHead>
          <TableHead>Detalhe</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {movements.map((m) => {
          const Icon = ICON[m.type];
          // createdAt é um instante real; formatDate/formatTime leem "hora de parede em UTC".
          const wall = shopNow(new Date(m.createdAt));
          return (
            <TableRow key={m.id}>
              <TableCell className="whitespace-nowrap text-foreground-muted">
                {formatDate(wall)} {formatTime(wall)}
              </TableCell>
              {showProduct && <TableCell className="font-medium text-foreground">{m.productName}</TableCell>}
              <TableCell>
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <Icon className="h-4 w-4 text-foreground-muted" />
                  {STOCK_MOVEMENT_LABEL[m.type]}
                </span>
              </TableCell>
              <TableCell className={cn("text-right font-semibold tabular-nums", m.quantity > 0 ? "text-success" : "text-danger")}>
                {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
              </TableCell>
              <TableCell className="text-right tabular-nums text-foreground">{m.balanceAfter}</TableCell>
              <TableCell className="text-sm text-foreground-muted">
                {[m.note, m.unitCost !== null ? `custo ${formatCurrency(m.unitCost)}` : null, m.userName].filter(Boolean).join(" · ") || "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
