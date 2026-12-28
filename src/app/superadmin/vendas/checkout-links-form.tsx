"use client";

import { useActionState } from "react";
import { saveCheckoutLinksAction } from "@/actions/superadmin";
import type { ActionResult } from "@/lib/action-helpers";
import { PLANS } from "@/lib/plans";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";

export function CheckoutLinksForm(links: { anual: string; mensal: string }) {
  const [state, formAction] = useActionState<ActionResult | undefined, FormData>(saveCheckoutLinksAction, undefined);

  return (
    <form action={formAction} className="grid max-w-2xl gap-4">
      {[PLANS.anual, PLANS.mensal].map((plan) => (
        <div key={plan.slug} className="space-y-1.5">
          <Label htmlFor={plan.slug}>
            Plano {plan.name.toLowerCase()} (R$ {plan.monthly}/mês)
          </Label>
          <Input id={plan.slug} name={plan.slug} type="url" defaultValue={links[plan.slug]} placeholder="https://…" />
          <p className="text-xs text-foreground-muted">
            {links[plan.slug] ? "Botão ligado ao checkout." : "Em branco, o botão leva ao WhatsApp de vendas."}{" "}
            <a href={plan.checkoutHref} target="_blank" rel="noopener noreferrer" className="text-secondary-light hover:underline">
              Testar o botão
            </a>
          </p>
        </div>
      ))}
      {state && !state.ok && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-success">Links salvos.</p>}
      <div>
        <SubmitButton pendingText="Salvando...">Salvar</SubmitButton>
      </div>
    </form>
  );
}
