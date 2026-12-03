"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History, Search } from "lucide-react";
import { registerStockEntryAction, registerStockExitAction, adjustStockAction } from "@/actions/stock";
import { EXIT_REASONS, STOCK_STATUS_LABEL, stockStatus, type StockStatus } from "@/lib/stock";
import { formatCurrency } from "@/lib/utils";
import type { StockRow } from "@/lib/data/stock";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { Boxes } from "lucide-react";

const STATUS_BADGE: Record<StockStatus, "success" | "warning" | "danger" | "muted"> = {
  ok: "success",
  low: "warning",
  out: "danger",
  untracked: "muted",
};

export type Filter = "ALL" | "ATTENTION" | "OUT" | "UNTRACKED";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "ATTENTION", label: "Baixo ou zerado" },
  { value: "OUT", label: "Sem estoque" },
  { value: "UNTRACKED", label: "Sem controle" },
];

type Dialog = { kind: "entry" | "exit" | "adjust"; product: StockRow } | null;

export function StockClient({ rows, initialFilter = "ALL" }: { rows: StockRow[]; initialFilter?: Filter }) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q) && !(r.sku ?? "").toLowerCase().includes(q)) return false;
      const status = stockStatus(r);
      if (filter === "ATTENTION") return r.active && (status === "low" || status === "out");
      if (filter === "OUT") return r.active && status === "out";
      if (filter === "UNTRACKED") return status === "untracked";
      return true;
    });
  }, [rows, filter, query]);

  return (
    <>
      <Card variant="solid">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar produtos">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors " +
                  (filter === f.value ? "seg-active" : "text-foreground-muted hover:text-foreground")
                }
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar produto ou código"
              className="pl-9"
              aria-label="Buscar produto ou código"
            />
          </div>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            icon={Boxes}
            title={rows.length === 0 ? "Nenhum produto cadastrado" : "Nenhum produto neste filtro"}
            description={rows.length === 0 ? "Cadastre produtos em Produtos para controlar o estoque aqui." : "Tente outro filtro ou limpe a busca."}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produto</TableHead>
                <TableHead className="text-right">Saldo</TableHead>
                <TableHead className="text-right">Mínimo</TableHead>
                <TableHead className="text-right">Custo médio</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="text-right">Movimentar</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <p className="font-medium text-foreground">
                      {r.name}
                      {!r.active && <span className="ml-2 text-xs font-normal text-foreground-muted">(inativo)</span>}
                    </p>
                    {r.sku && <p className="text-xs text-foreground-muted">Cód. {r.sku}</p>}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums text-foreground">
                    {r.trackStock ? r.stockQuantity : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-foreground-muted">{r.trackStock && r.minStock > 0 ? r.minStock : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums text-foreground-muted">
                    {r.trackStock && r.costPrice > 0 ? formatCurrency(r.costPrice) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-foreground-muted">{r.trackStock ? formatCurrency(r.value) : "—"}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE[r.status]} className="whitespace-nowrap">{STOCK_STATUS_LABEL[r.status]}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1.5">
                      {r.trackStock ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "entry", product: r })} title="Registrar entrada">
                            <ArrowDownToLine className="h-4 w-4" />
                            <span className="sr-only sm:not-sr-only">Entrada</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={r.stockQuantity === 0}
                            onClick={() => setDialog({ kind: "exit", product: r })}
                            title="Registrar saída"
                          >
                            <ArrowUpFromLine className="h-4 w-4" />
                            <span className="sr-only sm:not-sr-only">Saída</span>
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "adjust", product: r })} title="Ajustar pela contagem">
                            <ClipboardCheck className="h-4 w-4" />
                            <span className="sr-only sm:not-sr-only">Ajustar</span>
                          </Button>
                        </>
                      ) : (
                        <Link href={`/admin/products/${r.id}/edit`} className="text-sm text-secondary-light hover:underline">
                          Ativar controle
                        </Link>
                      )}
                      <Link
                        href={`/admin/stock/${r.id}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-foreground-muted hover:bg-[var(--surface-subtle-hover)] hover:text-foreground"
                        aria-label={`Histórico de ${r.name}`}
                        title="Histórico"
                      >
                        <History className="h-4 w-4" />
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {dialog && <MovementDialog key={`${dialog.kind}-${dialog.product.id}`} dialog={dialog} onClose={() => setDialog(null)} />}
    </>
  );
}

function MovementDialog({ dialog, onClose }: { dialog: NonNullable<Dialog>; onClose: () => void }) {
  const { kind, product } = dialog;
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState(kind === "adjust" ? String(product.stockQuantity) : "");
  const [unitCost, setUnitCost] = useState(product.costPrice > 0 ? String(product.costPrice) : "");
  const [reason, setReason] = useState<string>(EXIT_REASONS[0]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const quantity = Number(qty);
  const valid = qty.trim() !== "" && Number.isInteger(quantity) && (kind === "adjust" ? quantity >= 0 : quantity > 0);
  const preview =
    !valid ? null : kind === "entry" ? product.stockQuantity + quantity : kind === "exit" ? product.stockQuantity - quantity : quantity;
  const negative = preview !== null && preview < 0;

  const titles = { entry: "Registrar entrada", exit: "Registrar saída", adjust: "Ajustar estoque" } as const;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result =
        kind === "entry"
          ? await registerStockEntryAction({ productId: product.id, quantity, unitCost: unitCost === "" ? undefined : Number(unitCost), note: note || undefined })
          : kind === "exit"
            ? await registerStockExitAction({ productId: product.id, quantity, reason: reason as (typeof EXIT_REASONS)[number], note: note || undefined })
            : await adjustStockAction({ productId: product.id, countedQuantity: quantity, note });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`Estoque de ${product.name} agora é ${result.data?.balance ?? ""}.`);
      onClose();
    });
  }

  return (
    <Modal title={titles[kind]} onClose={onClose} busy={pending}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-foreground-muted">
          <span className="font-medium text-foreground">{product.name}</span> · saldo atual {product.stockQuantity}
        </p>

        <div className="space-y-1.5">
          <Label htmlFor="stock-qty">{kind === "adjust" ? "Quantidade contada (contagem física)" : "Quantidade"}</Label>
          <Input
            id="stock-qty"
            type="number"
            inputMode="numeric"
            min={kind === "adjust" ? 0 : 1}
            step={1}
            max={kind === "exit" ? product.stockQuantity : undefined}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            autoFocus
            required
          />
        </div>

        {kind === "entry" && (
          <div className="space-y-1.5">
            <Label htmlFor="stock-cost">Custo unitário (R$) — opcional</Label>
            <Input id="stock-cost" type="number" min={0} step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
            <p className="text-xs text-foreground-muted">Entra no cálculo do custo médio e do valor em estoque.</p>
          </div>
        )}

        {kind === "exit" && (
          <div className="space-y-1.5">
            <Label htmlFor="stock-reason">Motivo</Label>
            <Select id="stock-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {EXIT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="stock-note">{kind === "adjust" ? "Motivo do ajuste *" : "Observação — opcional"}</Label>
          <Input
            id="stock-note"
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder={kind === "entry" ? "Ex.: NF 1234, fornecedor X" : kind === "adjust" ? "Ex.: inventário de dezembro" : ""}
            required={kind === "adjust"}
          />
        </div>

        {preview !== null && (
          <p className={negative ? "text-sm text-danger" : "text-sm text-foreground-muted"}>
            {negative ? "Saldo insuficiente para esta saída." : `Saldo depois: ${preview}`}
          </p>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending || !valid || negative}>
            {pending ? "Salvando..." : "Confirmar"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
