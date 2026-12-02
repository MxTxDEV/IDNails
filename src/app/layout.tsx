import type { Metadata } from "next";
import { getAppBaseUrl } from "@/lib/app-url";
import { Montserrat, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

/**
 * Aplica o tema salvo ANTES do primeiro paint — sem isso, a página sempre
 * renderiza escura primeiro e só troca pra clara depois que o React
 * hidrata, causando um flash visível. Roda como script bloqueante logo no
 * início do <body>, antes de qualquer outro conteúdo.
 */
const THEME_INIT_SCRIPT = `
try {
  if (localStorage.getItem("theme") === "light") {
    document.documentElement.setAttribute("data-theme", "light");
  }
} catch (e) {}
`;

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  // metadataBase: sem ele a imagem de pré-visualização do link (logo da esmalteria no WhatsApp) não resolve para o endereço público.
  const base = await getAppBaseUrl().catch(() => null);
  return {
    ...(base ? { metadataBase: new URL(base) } : {}),
    title: "IDNails Demo | Agendamento online",
    description: "Agende seu horário na IDNails Demo. Gestão completa com IDNails.",
    manifest: "/manifest.json",
  };
}

export const viewport = {
  themeColor: "#080b0b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${montserrat.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <div className="app-backdrop" aria-hidden />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
