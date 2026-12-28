"use client";

import { useActionState } from "react";
import { activateAccessAction } from "@/actions/checkout";
import type { ActionResult } from "@/lib/action-helpers";

export function PasswordForm({ code, email }: { code: string; email: string }) {
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(activateAccessAction, undefined);
  const error = state && !state.ok ? (state.fieldErrors?.password?.[0] ?? state.error) : null;

  return (
    <form action={formAction} className="mt-6 space-y-4 rounded-3xl border border-[var(--ic-border)] bg-white p-5 sm:p-7">
      <input type="hidden" name="code" value={code} />
      {/* Para o celular salvar a senha junto com o login certo. */}
      <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
      <div>
        <label htmlFor="password" className="text-sm font-semibold">
          Senha
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          aria-describedby="password-ajuda"
          className="mt-1.5 h-12 w-full rounded-xl border border-[var(--ic-border-strong)] bg-white px-3.5 text-base outline-none focus-visible:border-[var(--ic-red)] focus-visible:ring-2 focus-visible:ring-[var(--ic-red)]/25"
        />
        <p id="password-ajuda" className={`mt-1 text-[13px] ${error ? "font-medium text-danger" : "text-[var(--ic-muted)]"}`}>
          {error ?? "Pelo menos 8 caracteres."}
        </p>
      </div>
      <button type="submit" disabled={pending} className="flex h-14 w-full items-center justify-center rounded-2xl bg-[var(--ic-red)] text-lg font-semibold text-white disabled:opacity-70">
        {pending ? "Entrando…" : "Criar senha e entrar"}
      </button>
    </form>
  );
}
