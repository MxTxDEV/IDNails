"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/lib/action-helpers";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";

type Defaults = { name?: string; price?: number; sku?: string; minStock?: number; trackStock?: boolean };

export function ProductForm({
  action,
  defaults,
  mode = "edit",
}: {
  mode?: "create" | "edit";
  action: (prev: ActionResult | undefined, formData: FormData) => Promise<ActionResult>;
  defaults?: Defaults;
}) {
  const [state, formAction] = useActionState<ActionResult | undefined, FormData>(action, undefined);
  const [trackStock, setTrackStock] = useState(defaults?.trackStock ?? true);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="name">Nome *</Label>
        <Input id="name" name="name" defaultValue={defaults?.name} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="price">Preço (R$) *</Label>
        <Input id="price" name="price" type="number" step="0.01" min="0" defaultValue={defaults?.price} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sku">Código / SKU</Label>
        <Input id="sku" name="sku" defaultValue={defaults?.sku} maxLength={60} placeholder="Opcional" />
      </div>

      <div className="space-y-3 rounded-xl border bg-[var(--surface-subtle)] p-3">
        <label className="flex items-start gap-2.5 text-sm text-foreground">
          <input
            type="checkbox"
            name="trackStock"
            checked={trackStock}
            onChange={(e) => setTrackStock(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--secondary)]"
          />
          <span>
            Controlar estoque
            <span className="block text-xs text-foreground-muted">O PDV baixa o saldo a cada venda e bloqueia a venda acima dele.</span>
          </span>
        </label>

        {trackStock && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="minStock">Estoque mínimo (alerta)</Label>
              <Input id="minStock" name="minStock" type="number" min="0" step="1" defaultValue={defaults?.minStock ?? 0} />
              <p className="text-xs text-foreground-muted">Avisa como &quot;estoque baixo&quot; quando o saldo chegar a este número. 0 = só avisa quando zerar.</p>
            </div>
            {mode === "create" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="initialStock">Estoque inicial</Label>
                  <Input id="initialStock" name="initialStock" type="number" min="0" step="1" defaultValue={0} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="unitCost">Custo unit. (R$)</Label>
                  <Input id="unitCost" name="unitCost" type="number" min="0" step="0.01" placeholder="Opcional" />
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {state && !state.ok && <p className="text-sm text-danger">{state.error}</p>}
      {state && state.ok && <p className="text-sm text-success">Produto salvo!</p>}
      <SubmitButton pendingText="Salvando...">Salvar produto</SubmitButton>
    </form>
  );
}
