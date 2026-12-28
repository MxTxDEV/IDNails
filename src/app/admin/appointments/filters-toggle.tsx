"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/** No celular os filtros ficam recolhidos atrás de um botão, para a agenda aparecer logo; no desktop, sempre abertos. */
export function FiltersToggle({ active, children }: { active: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="contents md:block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={active > 0 ? `Filtros (${active} ativo${active > 1 ? "s" : ""})` : "Filtros"}
        className={cn(
          "relative ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border md:hidden",
          open || active > 0 ? "border-secondary/40 text-secondary-light" : "text-foreground-muted"
        )}
      >
        <SlidersHorizontal className="h-4 w-4" />
        {active > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-secondary-dark text-[10px] font-bold text-white">{active}</span>
        )}
      </button>
      <div className={cn("w-full md:block", !open && "hidden")}>{children}</div>
    </div>
  );
}
