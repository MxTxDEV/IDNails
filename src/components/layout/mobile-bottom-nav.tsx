"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, CalendarPlus, LayoutDashboard, LogOut, Menu, Plus, ShoppingCart, TrendingDown, UserPlus, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/actions/auth";
import { ADMIN_NAV_SECTIONS } from "./nav-config";

type Item = { label: string; href: string; icon: LucideIcon; adminOnly?: boolean };

const LEFT: Item[] = [
  { label: "Início", href: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Agenda", href: "/admin/appointments", icon: CalendarClock },
];
const PDV: Item = { label: "PDV", href: "/admin/pdv", icon: ShoppingCart };

/** O que mais se cria no dia a dia — um toque no "+" em qualquer tela. */
const QUICK_ACTIONS: Item[] = [
  { label: "Novo agendamento", href: "/admin/appointments/new", icon: CalendarPlus },
  { label: "Vender ou receber", href: "/admin/pdv", icon: ShoppingCart },
  { label: "Nova cliente", href: "/admin/customers", icon: UserPlus },
  { label: "Lançar despesa", href: "/admin/financial/expenses", icon: TrendingDown, adminOnly: true },
];

/**
 * Navegação do celular (o desktop tem a sidebar): três atalhos, o "+" no centro com as ações rápidas e
 * "Mais" com todas as telas em grade. As duas folhas sobem do rodapé, ao alcance do polegar.
 */
export function MobileBottomNav({ isAdmin, userName, roleLabel }: { isAdmin: boolean; userName: string; roleLabel: string }) {
  const pathname = usePathname();
  const [sheet, setSheet] = useState<"quick" | "more" | null>(null);
  const close = () => setSheet(null);

  return (
    <>
      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t bg-[var(--background-elevated)] px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(190,24,93,0.08)] md:hidden"
      >
        {LEFT.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}
        <button
          type="button"
          onClick={() => setSheet("quick")}
          aria-label="Criar"
          aria-haspopup="dialog"
          className="mx-auto -mt-5 flex h-14 w-14 items-center justify-center rounded-full border-4 border-[var(--background-elevated)] bg-secondary-dark text-white shadow-[0_6px_18px_var(--brand-glow)] transition-transform active:scale-95"
        >
          <Plus className="h-6 w-6" strokeWidth={2.5} />
        </button>
        <NavLink item={PDV} pathname={pathname} />
        <button
          type="button"
          onClick={() => setSheet("more")}
          aria-haspopup="dialog"
          className="flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-foreground-muted active:text-secondary-light"
        >
          <Menu className="h-5 w-5" />
          Mais
        </button>
      </nav>

      {sheet === "quick" && (
        <Sheet title="O que você quer fazer?" onClose={close}>
          <ul className="grid grid-cols-2 gap-2">
            {QUICK_ACTIONS.filter((a) => isAdmin || !a.adminOnly).map((action, i) => (
              <li key={action.label}>
                <Link
                  href={action.href}
                  onClick={close}
                  className={cn(
                    "flex h-full min-h-20 flex-col justify-between gap-2 rounded-2xl border p-3 text-sm font-semibold active:scale-[0.98]",
                    i === 0 ? "border-transparent bg-secondary-dark text-white" : "bg-[var(--surface-subtle)] text-foreground"
                  )}
                >
                  <action.icon className="h-5 w-5" />
                  {action.label}
                </Link>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {sheet === "more" && (
        <Sheet title="Todas as telas" onClose={close}>
          <div className="space-y-4">
            {ADMIN_NAV_SECTIONS.map((section, i) => {
              const items = section.items.filter((item) => isAdmin || !item.adminOnly);
              if (items.length === 0) return null;
              return (
                <div key={i}>
                  {section.title && <p className="mb-1.5 text-xs font-medium text-foreground-muted">{section.title}</p>}
                  <ul className="grid grid-cols-4 gap-1.5">
                    {items.map((item) => {
                      const active = pathname === item.href;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={close}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "flex h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-xl px-0.5 text-center text-[10.5px] font-medium leading-tight tracking-tight active:scale-95",
                              active ? "bg-[var(--badge-secondary-bg)] text-secondary-light" : "bg-[var(--surface-subtle)] text-foreground"
                            )}
                          >
                            <item.icon className="h-5 w-5 shrink-0" />
                            {item.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            <div className="flex items-center justify-between border-t pt-3">
              <p className="min-w-0 truncate text-sm text-foreground">
                {userName} <span className="text-xs text-foreground-muted">({roleLabel})</span>
              </p>
              <form action={logoutAction}>
                <button type="submit" className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-foreground-muted">
                  <LogOut className="h-4 w-4" /> Sair
                </button>
              </form>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}

function NavLink({ item, pathname }: { item: Item; pathname: string }) {
  const active = pathname === item.href || pathname.startsWith(item.href + "/");
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors active:text-secondary-light",
        active ? "text-secondary-light" : "text-foreground-muted"
      )}
    >
      <item.icon className="h-5 w-5" />
      {item.label}
    </Link>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    // A página atrás não rola enquanto a folha está aberta.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end md:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <div className="anim-overlay-in absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="anim-sheet-in relative max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--background-elevated)] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-base font-semibold text-foreground">{title}</p>
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-foreground-muted">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
