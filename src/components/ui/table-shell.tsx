"use client";

import { useEffect, useRef } from "react";

/**
 * Copia o título de cada coluna (`<th>`) para o `data-label` das células, que o CSS mostra no celular.
 * Feito aqui, uma vez, para todas as tabelas do sistema ganharem a versão de fichas sem mudar cada página.
 */
export function TableShell({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const label = () => {
      const heads = [...root.querySelectorAll("thead th")].map((th) => th.textContent?.trim() ?? "");
      // Tabela com muitas colunas usa três por linha na ficha, para não ficar comprida.
      root.dataset.wide = String(heads.filter(Boolean).length >= 5);
      for (const row of root.querySelectorAll<HTMLTableRowElement>("tbody tr")) {
        [...row.cells].forEach((cell, i) => {
          const text = cell.colSpan > 1 ? "" : (heads[i] ?? "");
          if (cell.dataset.label !== text) cell.dataset.label = text;
        });
      }
    };
    label();
    // Listas filtradas no cliente (estoque, profissionais) trocam as linhas sem recarregar a página.
    const observer = new MutationObserver(label);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
