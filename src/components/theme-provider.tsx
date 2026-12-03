"use client";

import { createContext, useContext } from "react";
import { Toaster } from "sonner";

type Theme = "light";

const ThemeContext = createContext<{ theme: Theme }>({ theme: "light" });

/**
 * O IDNails tem um único tema, claro (branco + rosa) — não existe modo escuro.
 * O contexto continua existindo porque BrandLogo e os gráficos do dashboard
 * leem o tema por aqui; o valor é sempre "light".
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ThemeContext.Provider value={{ theme: "light" }}>
      {children}
      <Toaster richColors position="top-right" theme="light" />
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
