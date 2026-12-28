"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * Janela de confirmação/edição. Vai pro <body> (portal) — dentro de tabela ou de coluna com overflow
 * um <div> não pode ficar — com painel opaco (o vidro translúcido do tema deixa o texto ilegível).
 * No celular sobe do rodapé, ao alcance do polegar. Fecha com Esc ou clicando fora (a menos que `busy`, enquanto grava).
 */
export function Modal({
  title,
  icon,
  onClose,
  busy = false,
  className,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:overflow-y-auto sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/60" onClick={busy ? undefined : onClose} />
      <div className={cn("relative z-10 anim-sheet-in max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-t-3xl border bg-[var(--background-elevated)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left shadow-[var(--shadow-2)] sm:max-h-none sm:animate-none sm:overflow-visible sm:rounded-2xl sm:p-6", className)}>
        <div aria-hidden className="mx-auto -mt-2 h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden" />
        <div className="flex items-center gap-2 text-foreground">
          {icon}
          <p className="text-lg font-semibold tracking-tight">{title}</p>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
