"use client";

import { startTransition, useActionState, useEffect } from "react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { startCheckoutAction } from "@/actions/checkout";
import type { ActionResult } from "@/lib/action-helpers";
import type { PlanSlug } from "@/lib/plans";

const FIELDS = [
  { name: "buyerName", label: "Seu nome", type: "text", autoComplete: "name" },
  { name: "studioName", label: "Nome do studio", type: "text", autoComplete: "organization", hint: "É o nome que as clientes veem. Se trabalha sozinha, pode ser o seu." },
  { name: "whatsapp", label: "WhatsApp com DDD", type: "tel", autoComplete: "tel-national" },
  { name: "email", label: "E-mail", type: "email", autoComplete: "email" },
] as const;

export function CheckoutForm({ plan, campaign }: { plan: PlanSlug; campaign: string }) {
  const [state, formAction, pending] = useActionState<ActionResult<{ url: string }> | undefined, FormData>(startCheckoutAction, undefined);
  const url = state?.ok ? state.data?.url : undefined;
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const busy = pending || !!url;

  // Navegação comum para o Mercado Pago (a política de segurança do site não deixa formulário sair para outro domínio).
  useEffect(() => {
    if (url) window.location.assign(url);
  }, [url]);

  return (
    <form
      onSubmit={(event) => {
        // Sem `action` direto: o React limparia os campos quando há erro.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="mt-6 space-y-4 rounded-3xl border border-[var(--ic-border)] bg-white p-5 sm:p-7"
    >
      <input type="hidden" name="plan" value={plan} />
      <input type="hidden" name="campaign" value={campaign} />
      {FIELDS.map((field) => {
        const hint = field.name === "email" ? (plan === "mensal" ? "Use o mesmo e-mail da sua conta do Mercado Pago. Ele também será o seu login." : "Será o seu login.") : "hint" in field ? field.hint : undefined;
        const error = errors?.[field.name]?.[0];
        return (
          <div key={field.name}>
            <label htmlFor={field.name} className="text-sm font-semibold">
              {field.label}
            </label>
            <input
              id={field.name}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              required
              aria-invalid={!!error}
              aria-describedby={error || hint ? `${field.name}-ajuda` : undefined}
              className="mt-1.5 h-12 w-full rounded-xl border border-[var(--ic-border-strong)] bg-white px-3.5 text-base outline-none focus-visible:border-[var(--ic-red)] focus-visible:ring-2 focus-visible:ring-[var(--ic-red)]/25"
            />
            {(error || hint) && (
              <p id={`${field.name}-ajuda`} className={`mt-1 text-[13px] ${error ? "font-medium text-danger" : "text-[var(--ic-muted)]"}`}>
                {error ?? hint}
              </p>
            )}
          </div>
        );
      })}
      {state && !state.ok && !errors && (
        <p role="alert" className="rounded-xl bg-[var(--badge-danger-bg)] p-3 text-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={busy} className="flex h-14 w-full items-center justify-center rounded-2xl bg-[var(--ic-red)] text-lg font-semibold text-white transition-colors hover:bg-[var(--ic-red-dark)] disabled:opacity-70">
        {busy ? "Abrindo o Mercado Pago…" : "Ir para o pagamento"}
      </button>
      <p className="flex items-start gap-2 text-[13px] text-[var(--ic-muted)]">
        <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          Você paga na página do Mercado Pago. {plan === "mensal" ? "A renovação é automática no cartão, todo mês." : "Aceita Pix e cartão."} Ao continuar, você concorda com os{" "}
          <Link href="/termos" className="underline">
            termos de uso
          </Link>
          .
        </span>
      </p>
    </form>
  );
}
