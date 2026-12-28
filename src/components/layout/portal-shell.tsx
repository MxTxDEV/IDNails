"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, CalendarPlus, CalendarClock, Repeat, User, LogOut } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { SkipLink } from "./skip-link";
import { cn } from "@/lib/utils";
import { logoutCustomerAction } from "@/actions/customer-auth";

export function PortalShell({
  children,
  customerName,
  companySlug,
  companyName,
  companyLogoUrl,
}: {
  children: React.ReactNode;
  customerName: string;
  companySlug: string;
  companyName: string;
  companyLogoUrl: string | null;
}) {
  const pathname = usePathname();
  const base = `/portal/${companySlug}`;
  const NAV = [
    { label: "Início", href: `${base}/dashboard`, icon: LayoutDashboard },
    { label: "Agendar", href: `${base}/book`, icon: CalendarPlus },
    { label: "Meus horários", href: `${base}/appointments`, icon: CalendarClock },
    { label: "Recorrências", href: `${base}/recurring-appointments`, icon: Repeat },
    { label: "Perfil", href: `${base}/profile`, icon: User },
  ];

  return (
    <div className="flex min-h-screen flex-col pb-20 md:pb-0">
      <SkipLink />
      <header className="glass sticky top-0 z-30 flex h-14 items-center justify-between px-4 md:px-6">
        <Link href={`${base}/dashboard`}>
          <CompanyLogo logoUrl={companyLogoUrl} name={companyName} height={30} wide />
        </Link>
        <nav aria-label="Navegação principal" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-[var(--surface-subtle)] text-foreground" : "text-foreground-muted hover:text-foreground"
                )}
              >
                <item.icon className="h-4 w-4" /> {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-foreground-muted sm:block">{customerName}</span>
          <form action={logoutCustomerAction.bind(null, companySlug)}>
            <button type="submit" className="rounded-xl p-2 text-foreground-muted hover:bg-[var(--surface-subtle-hover)]" aria-label="Sair">
              <LogOut className="h-5 w-5" />
            </button>
          </form>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-4 outline-none md:px-6 md:py-6">{children}</main>

      <nav aria-label="Navegação inferior" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t bg-[var(--background-elevated)] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(190,24,93,0.08)] md:hidden">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-[11px] font-medium tracking-tight transition-colors",
                active ? "text-secondary-light" : "text-foreground-muted"
              )}
            >
              <item.icon className="h-5 w-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
