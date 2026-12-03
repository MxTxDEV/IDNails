import Image from "next/image";
import { cn } from "@/lib/utils";

// Duas versões da mesma logo (largura/altura nativas dos arquivos). A largura
// é calculada a partir da altura pedida para não esticar nem distorcer.
const VARIANTS = {
  // Unha + "ID Nails" lado a lado — barras de navegação, rodapés, cabeçalhos.
  horizontal: { src: "/logo-idnails-horizontal.png", ratio: 900 / 250 },
  // Unha em cima, texto embaixo — hero da home e telas de login.
  stacked: { src: "/logo-idnails-dark.png", ratio: 900 / 699 },
} as const;

/**
 * Logotipo da plataforma (IDNails) — usado nas telas sem uma empresa
 * específica em contexto (landing page, login). O produto só tem tema
 * claro, então existe uma única paleta (traço vinho sobre fundo claro).
 */
export function BrandLogo({
  height = 28,
  variant = "horizontal",
  className,
}: {
  height?: number;
  variant?: keyof typeof VARIANTS;
  className?: string;
}) {
  const { src, ratio } = VARIANTS[variant];
  return (
    <Image
      src={src}
      alt="IDNails"
      width={Math.round(height * ratio)}
      height={height}
      className={cn("object-contain", className)}
      priority
    />
  );
}
