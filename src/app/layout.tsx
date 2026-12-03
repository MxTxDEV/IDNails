import type { Metadata } from "next";
import { getAppBaseUrl } from "@/lib/app-url";
import { Montserrat, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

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
  themeColor: "#fff5f8",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${montserrat.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <div className="app-backdrop" aria-hidden />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
