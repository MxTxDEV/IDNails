import { cn } from "@/lib/utils";

// Logo padrão da empresa padrão (versão empilhada, quase quadrada).
// Em faixas largas (sidebar, cabeçalhos) trocamos pela versão horizontal para
// o texto continuar legível; logos enviadas pelo administrador não são tocadas.
const DEFAULT_STACKED = "/logo-idnails-dark.png";
const DEFAULT_HORIZONTAL = "/logo-idnails-horizontal.png";

/**
 * Logo da empresa (tenant), configurável em /admin/settings. Sem logo
 * definida, cai para o nome da empresa em texto — nunca mostra a logo de
 * outra empresa como "padrão". Usa <img> puro (não next/image) porque a URL
 * é definida livremente pelo administrador de cada empresa, fora do
 * domínio conhecido em tempo de build.
 */
export function CompanyLogo({
  logoUrl,
  name,
  height = 28,
  wide = false,
  square = false,
  className,
}: {
  logoUrl?: string | null;
  name: string;
  height?: number;
  /** true em faixas largas (sidebar, topo): usa a versão horizontal da logo padrão. */
  wide?: boolean;
  /** true em molduras pequenas e quadradas: sem logo, mostra a inicial em vez do nome cortado. */
  square?: boolean;
  className?: string;
}) {
  if (logoUrl) {
    const src = wide && logoUrl === DEFAULT_STACKED ? DEFAULT_HORIZONTAL : logoUrl;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name}
        style={{ height }}
        className={cn("w-auto max-w-[180px] object-contain", className)}
      />
    );
  }

  if (square) {
    return (
      <span role="img" aria-label={name} className="font-bold text-secondary-dark" style={{ fontSize: Math.round(height * 0.75), lineHeight: 1 }}>
        {name.trim().charAt(0).toUpperCase()}
      </span>
    );
  }

  return (
    <span
      className={cn("truncate font-semibold tracking-tight text-foreground", className)}
      style={{ fontSize: Math.round(height * 0.6), lineHeight: 1 }}
    >
      {name}
    </span>
  );
}
