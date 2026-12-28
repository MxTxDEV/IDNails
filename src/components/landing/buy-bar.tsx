"use client";

import { useEffect, useState } from "react";
import { PLANS } from "@/lib/plans";
import { CountUp } from "./landing-motion";

/** Barra de compra fixa no rodapé do celular. Some enquanto o topo ou os planos (que já têm os botões) estão na tela. */
export function BuyBar() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScreen = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) onScreen.add(e.target);
        else onScreen.delete(e.target);
      }
      setVisible(onScreen.size === 0);
      // Margem: só conta como "na tela" quando os botões da seção estão de fato visíveis, não só a beirada dela.
    }, { rootMargin: "-80px 0px" });
    document.querySelectorAll("[data-has-buy], [data-hide-buy]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div
      inert={!visible}
      className={`fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-[var(--ic-border)] bg-white px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 transition-transform duration-300 motion-reduce:transition-none md:hidden ${visible ? "" : "translate-y-full"}`}
    >
      <p className="leading-tight">
        <span className="block font-display text-lg font-bold">R$ <CountUp value={PLANS.anual.monthly} />/mês</span>
        <span className="text-xs text-[var(--ic-muted)]">no plano anual</span>
      </p>
      <a href="#planos" className="flex h-12 items-center rounded-xl bg-[var(--ic-red)] px-6 font-semibold text-white active:bg-[var(--ic-red-dark)]">
        Escolher plano
      </a>
    </div>
  );
}
