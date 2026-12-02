"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import type { ActionResult } from "@/lib/action-helpers";
import { updateAppointmentPaymentsAction } from "@/actions/financial";
import { PAYMENT_METHOD_LABEL } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";

type Row = { key: string; id?: string; amount: string; paymentMethod: string; paidAt: string };

export function EditPaymentForm({
  appointmentId,
  payments,
}: {
  appointmentId: string;
  payments: { id: string; amount: number; paymentMethod: string; paidAt: string }[];
}) {
  const action = updateAppointmentPaymentsAction.bind(null, appointmentId);
  const [state, formAction] = useActionState<ActionResult | undefined, FormData>(action, undefined);
  const [rows, setRows] = useState<Row[]>(payments.map((p) => ({ key: p.id, id: p.id, amount: String(p.amount), paymentMethod: p.paymentMethod, paidAt: p.paidAt })));

  const payload = JSON.stringify(rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), amount: Number(r.amount), paymentMethod: r.paymentMethod, paidAt: r.paidAt })));
  const update = (key: string, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: string) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  const add = () => setRows((prev) => [...prev, { key: `new-${Date.now()}`, amount: "", paymentMethod: prev.some((r) => r.paymentMethod === "CASH") ? "PIX" : "CASH", paidAt: prev[0]?.paidAt ?? new Date().toISOString().slice(0, 10) }]);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="payments" value={payload} />
      {rows.map((row, index) => (
        <div key={row.key} className="space-y-3 rounded-xl border p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-foreground">{rows.length > 1 ? `Forma de pagamento ${index + 1}` : "Pagamento"}</p>
            {rows.length > 1 && (
              <button type="button" onClick={() => remove(row.key)} aria-label="Remover esta forma de pagamento" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger hover:bg-danger/10">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`amount-${row.key}`}>Valor pago (R$) *</Label>
            <Input
              id={`amount-${row.key}`}
              type="number"
              step="0.01"
              min="0.01"
              value={row.amount}
              onChange={(e) => update(row.key, { amount: e.target.value })}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`method-${row.key}`}>Método de pagamento *</Label>
            <Select id={`method-${row.key}`} value={row.paymentMethod} onChange={(e) => update(row.key, { paymentMethod: e.target.value })}>
              {Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`date-${row.key}`}>Data do pagamento *</Label>
            <Input id={`date-${row.key}`} type="date" value={row.paidAt} onChange={(e) => update(row.key, { paidAt: e.target.value })} required />
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={add} disabled={rows.length >= 6}>
        <Plus className="h-4 w-4" /> Adicionar outra forma de pagamento
      </Button>
      {state && !state.ok && <p className="text-sm text-danger">{state.error}</p>}
      <div className="flex gap-2">
        <SubmitButton pendingText="Salvando...">Salvar alterações</SubmitButton>
        <Link href="/admin/appointments">
          <Button type="button" variant="outline">
            Cancelar
          </Button>
        </Link>
      </div>
    </form>
  );
}
