"use client";

import Link from "next/link";
import { LogOut, ShieldAlert } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { SidebarNav } from "./sidebar-nav";
import { ADMIN_NAV_SECTIONS } from "./nav-config";
import { NotificationsBell, type BellNotification } from "./notifications-bell";
import { CommandPalette } from "./command-palette";
import { SkipLink } from "./skip-link";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { logoutAction } from "@/actions/auth";
import { stopImpersonationAction } from "@/actions/superadmin";

export function AdminShell({
  children,
  userName,
  roleLabel,
  isAdmin,
  notifications,
  unreadCount,
  impersonatedBy,
  companyName,
  companyLogoUrl,
}: {
  children: React.ReactNode;
  userName: string;
  roleLabel: string;
  isAdmin: boolean;
  notifications: BellNotification[];
  unreadCount: number;
  impersonatedBy?: { id: string; name: string } | null;
  companyName: string;
  companyLogoUrl: string | null;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SkipLink />
      {impersonatedBy && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-b border-warning/30 bg-[var(--badge-warning-bg)] px-4 py-2 text-center text-sm font-medium text-warning">
          <ShieldAlert className="h-4 w-4" />
          {impersonatedBy.name} está acessando este painel como {userName}.
          <form action={stopImpersonationAction}>
            <button type="submit" className="ml-1 underline underline-offset-2 hover:no-underline">
              Voltar ao SuperAdmin
            </button>
          </form>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
      {/* Sidebar - desktop (fixa: acompanha a rolagem da página) */}
      <aside className="glass sticky top-0 hidden h-dvh w-64 shrink-0 self-start md:flex md:flex-col">
        <div className="flex h-16 items-center border-b px-5">
          <CompanyLogo logoUrl={companyLogoUrl} name={companyName} height={38} wide />
        </div>
        <SidebarNav sections={ADMIN_NAV_SECTIONS} isAdmin={isAdmin} />
        <div className="border-t p-3">
          <p className="truncate px-3 text-xs text-foreground-muted">{roleLabel}</p>
        </div>
      </aside>

      <div className="flex min-h-full min-w-0 flex-1 flex-col">
        <header className="glass sticky top-0 z-30 flex h-14 items-center justify-between px-4 md:h-16 md:px-6">
          {/* No celular o menu completo fica em "Mais", no rodapé; aqui em cima só a marca. */}
          <Link href="/admin/dashboard" className="min-w-0 md:hidden" aria-label="Início">
            <CompanyLogo logoUrl={companyLogoUrl} name={companyName} height={30} wide />
          </Link>
          <div className="hidden flex-1 md:block" />
          <div className="flex items-center gap-1.5 md:gap-3">
            <CommandPalette />
            <NotificationsBell notifications={notifications} unreadCount={unreadCount} />
            <div className="hidden items-center gap-2 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-secondary to-secondary-dark text-xs font-semibold text-white">
                {userName.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-sm font-medium text-foreground">{userName}</span>
            </div>
            <form action={logoutAction} className="hidden md:block">
              <button
                type="submit"
                className="rounded-xl p-2 text-foreground-muted hover:bg-[var(--surface-subtle-hover)]"
                aria-label="Sair"
                title="Sair"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </form>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-4 pb-28 outline-none md:px-6 md:py-6">
          {children}
        </main>
      </div>
      </div>
      <MobileBottomNav isAdmin={isAdmin} userName={userName} roleLabel={roleLabel} />
    </div>
  );
}
