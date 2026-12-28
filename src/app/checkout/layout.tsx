import type { Metadata } from "next";
import Link from "next/link";
import { Gabarito } from "next/font/google";
import { BrandLogo } from "@/components/brand-logo";

const gabarito = Gabarito({ subsets: ["latin"], variable: "--font-gabarito", display: "swap" });

export const metadata: Metadata = { title: "Assinar o IDNails", robots: { index: false } };

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${gabarito.variable} ic-landing min-h-dvh pb-10 [--font-display:var(--font-gabarito)]`}>
      <header className="mx-auto flex h-16 max-w-lg items-center justify-between px-5">
        <Link href="/" aria-label="Página inicial">
          <BrandLogo height={34} />
        </Link>
        <Link href="/#planos" className="flex h-11 items-center text-sm font-semibold text-[var(--ic-red)]">
          Ver planos
        </Link>
      </header>
      <main className="mx-auto max-w-lg px-5 pt-2">{children}</main>
    </div>
  );
}
