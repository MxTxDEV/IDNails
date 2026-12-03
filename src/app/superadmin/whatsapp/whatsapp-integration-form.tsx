"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";
import { removeWhatsappIntegrationAction, saveWhatsappIntegrationAction } from "@/actions/superadmin";
import type { ActionResult } from "@/lib/action-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";

export function WhatsappIntegrationForm({ apiUrl, hasKey, configured }: { apiUrl: string; hasKey: boolean; configured: boolean }) {
  const [state, formAction] = useActionState<ActionResult | undefined, FormData>(saveWhatsappIntegrationAction, undefined);
  const [removing, startRemove] = useTransition();

  function remove() {
    if (!confirm("Remover a integração? Todas as empresas voltam ao modo mock e as mensagens deixam de ser enviadas de verdade.")) return;
    startRemove(async () => {
      const result = await removeWhatsappIntegrationAction();
      if (result.ok) toast.success("Integração removida.");
      else toast.error(result.error);
    });
  }

  return (
    <form action={formAction} className="grid max-w-2xl gap-4">
      <div className="space-y-1.5">
        <Label htmlFor="apiUrl">URL do Evolution API</Label>
        <Input id="apiUrl" name="apiUrl" type="url" required defaultValue={apiUrl} placeholder="https://evolution.seudominio.com" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="apiKey">Chave de API</Label>
        <Input
          id="apiKey"
          name="apiKey"
          type="password"
          autoComplete="off"
          required={!hasKey}
          placeholder={hasKey ? "•••••••• (deixe em branco para manter a atual)" : ""}
        />
      </div>
      {state && !state.ok && <p className="text-sm text-danger">{state.error}</p>}
      {state && state.ok && <p className="text-sm text-success">Integração salva!</p>}
      <div className="flex gap-3">
        <SubmitButton pendingText="Salvando...">Salvar</SubmitButton>
        {configured && (
          <Button type="button" variant="outline" disabled={removing} onClick={remove}>
            Remover integração
          </Button>
        )}
      </div>
    </form>
  );
}
