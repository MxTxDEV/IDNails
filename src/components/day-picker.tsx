"use client";

import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Escolhe UM dia no calendário e abre `basePath?period=day:AAAA-MM-DD`.
 * Usa o seletor de data nativo (no iPad/iPhone abre a roda de data do sistema).
 * `activeIso` = dia atualmente filtrado (destaca o botão); `maxIso` = hoje na
 * esmalteria, vindo do servidor — não usa o relógio do aparelho para não
 * liberar um "amanhã" por diferença de fuso.
 */
export function DayPicker({
  basePath,
  activeIso,
  maxIso,
  className,
}: {
  basePath: string;
  activeIso: string | null;
  maxIso: string;
  className?: string;
}) {
  const router = useRouter();

  return (
    <label
      className={cn(
        "relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-all sm:text-sm",
        activeIso ? "seg-active" : "bg-[var(--surface-subtle)] text-foreground-muted hover:text-foreground",
        className
      )}
    >
      <CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
      <span className="whitespace-nowrap">{activeIso ? activeIso.split("-").reverse().join("/") : "Escolher dia"}</span>
      <input
        type="date"
        aria-label="Escolher um dia para ver o faturamento"
        value={activeIso ?? ""}
        min="2000-01-01"
        max={maxIso}
        // Cobre o botão inteiro: tocar em qualquer ponto abre o calendário.
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        onChange={(event) => {
          const value = event.target.value;
          if (value) router.push(`${basePath}?period=day:${value}`);
        }}
      />
    </label>
  );
}
