import { createLucideIcon } from "lucide-react";

/** Vidro de esmalte (tampa, gargalo e frasco) — usado para "Serviços". Mesma API dos ícones do lucide. */
export const NailPolish = createLucideIcon("NailPolish", [
  ["rect", { x: "10", y: "2", width: "4", height: "7", rx: "1", key: "cap" }],
  ["path", { d: "M9 11V9h6v2", key: "neck" }],
  ["rect", { x: "6", y: "11", width: "12", height: "10", rx: "3", key: "bottle" }],
  ["path", { d: "M6 15.5h12", key: "label" }],
]);
