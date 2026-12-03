"use client";

/**
 * Recharts não lê custom properties CSS diretamente (SVG puro, sem
 * cascata) — os valores aqui espelham os tokens de src/app/globals.css.
 * Se um token mudar lá, precisa espelhar aqui também.
 */
const THEME = {
  accent: "#be185d", // --secondary-light
  axis: "#7a5468", // --foreground-muted
  tooltipBg: "#ffffff", // --background-elevated
  tooltipBorder: "rgba(190,24,93,0.14)", // --border-glass
  tooltipText: "#3a1d2b", // --foreground
  cursor: "rgba(190,24,93,0.1)",
  // rosa de marca primeiro; os demais distinguem séries sem lavar contra o card branco.
  categorical: ["#be185d", "#b45309", "#0f766e", "#7c3aed", "#2563eb", "#b91c1c"],
};

export function useChartTheme() {
  return THEME;
}
