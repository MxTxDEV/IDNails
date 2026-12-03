import Image from "next/image";
import { cn } from "@/lib/utils";

// Proporção nativa do arquivo (largura/altura) — a largura é calculada a
// partir da altura pedida para não esticar nem distorcer a logo.
const ASPECT_RATIO = 364 / 172;

/**
 * Logotipo da plataforma (IDNails) — usado nas telas sem uma empresa
 * específica em contexto (landing page, login). O produto só tem tema
 * claro, então existe uma única versão (traço escuro sobre fundo claro).
 */
export function BrandLogo({ height = 28, className }: { height?: number; className?: string }) {
  return (
    <Image
      src="/logo-idnails-dark.png"
      alt="IDNails"
      width={Math.round(height * ASPECT_RATIO)}
      height={height}
      className={cn("object-contain", className)}
      priority
    />
  );
}
