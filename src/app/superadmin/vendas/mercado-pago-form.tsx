"use client";

import { useActionState } from "react";
import { saveMercadoPagoAction } from "@/actions/superadmin";
import type { ActionResult } from "@/lib/action-helpers";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";

export function MercadoPagoForm({ hasToken, hasSecret, webhookUrl }: { hasToken: boolean; hasSecret: boolean; webhookUrl: string }) {
  const [state, formAction] = useActionState<ActionResult<{ account: string }> | undefined, FormData>(saveMercadoPagoAction, undefined);
  const saved = "•••••••• (em branco, mantém o atual)";

  return (
    <form action={formAction} className="grid max-w-2xl gap-4">
      <div className="space-y-1.5">
        <Label htmlFor="accessToken">1. Access Token de produção</Label>
        <Input id="accessToken" name="accessToken" type="password" autoComplete="off" required={!hasToken} placeholder={hasToken ? saved : "APP_USR-…"} />
        <p className="text-xs text-foreground-muted">Mercado Pago Developers &gt; Suas integrações &gt; sua aplicação &gt; Credenciais de produção.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="webhookUrl">2. Cole este endereço em Webhooks, no Mercado Pago</Label>
        <Input id="webhookUrl" readOnly value={webhookUrl} onFocus={(e) => e.target.select()} />
        <p className="text-xs text-foreground-muted">Marque os eventos &quot;Pagamentos&quot; e &quot;Planos e assinaturas&quot;.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="webhookSecret">3. Assinatura secreta do webhook</Label>
        <Input id="webhookSecret" name="webhookSecret" type="password" autoComplete="off" placeholder={hasSecret ? saved : ""} />
        <p className="text-xs text-foreground-muted">Aparece na mesma tela depois de salvar o webhook. Sem ela, qualquer um pode nos mandar avisos (o pagamento é sempre conferido no Mercado Pago).</p>
      </div>
      {state && !state.ok && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-success">Conectado. As vendas caem na conta {state.data?.account}.</p>}
      <div>
        <SubmitButton pendingText="Conferindo...">Salvar e conferir</SubmitButton>
      </div>
    </form>
  );
}
