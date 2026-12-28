import type { LucideIcon } from "lucide-react";
import { NailPolish } from "@/components/icons/nail-polish";
import {
  LayoutDashboard,
  CalendarClock,
  Users,
  UserCog,
  Wallet,
  TrendingUp,
  TrendingDown,
  Target,
  FileBarChart,
  Bell,
  MessageCircle,
  Settings,
  Building2,
  ShieldCheck,
  UserCog2,
  ShoppingCart,
  Package,
  Boxes,
  KeyRound,
  ClipboardList,
  Repeat,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Só aparece pro ADMIN — login de profissional só vê as próprias métricas, nunca dados financeiros/de outro profissional. */
  adminOnly?: boolean;
};
export type NavSection = { title?: string; items: NavItem[] };

export const ADMIN_NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
      { label: "PDV", href: "/admin/pdv", icon: ShoppingCart },
    ],
  },
  {
    title: "Agenda",
    items: [
      { label: "Agendamentos", href: "/admin/appointments", icon: CalendarClock },
      { label: "Lista de Espera", href: "/admin/waitlist", icon: ClipboardList },
      { label: "Recorrências", href: "/admin/recurring-appointments", icon: Repeat },
      { label: "Clientes", href: "/admin/customers", icon: Users },
      { label: "Profissionais", href: "/admin/professionals", icon: UserCog },
      { label: "Serviços", href: "/admin/services", icon: NailPolish },
      { label: "Produtos", href: "/admin/products", icon: Package },
      { label: "Estoque", href: "/admin/stock", icon: Boxes, adminOnly: true },
    ],
  },
  {
    title: "Financeiro",
    items: [
      { label: "Visão geral", href: "/admin/financial", icon: Wallet, adminOnly: true },
      { label: "Receitas", href: "/admin/financial/income", icon: TrendingUp, adminOnly: true },
      { label: "Despesas", href: "/admin/financial/expenses", icon: TrendingDown, adminOnly: true },
      { label: "Metas", href: "/admin/goals", icon: Target },
      { label: "Relatórios", href: "/admin/reports", icon: FileBarChart, adminOnly: true },
    ],
  },
  {
    title: "Sistema",
    items: [
      { label: "Usuários", href: "/admin/users", icon: UserCog2, adminOnly: true },
      { label: "Notificações", href: "/admin/notifications", icon: Bell },
      { label: "WhatsApp", href: "/admin/whatsapp", icon: MessageCircle },
      { label: "Configurações", href: "/admin/settings", icon: Settings },
    ],
  },
];

export const SUPERADMIN_NAV_SECTIONS: NavSection[] = [
  { items: [{ label: "Dashboard", href: "/superadmin/dashboard", icon: LayoutDashboard }] },
  {
    title: "Plataforma",
    items: [
      { label: "Empresas", href: "/superadmin/companies", icon: Building2 },
      { label: "Usuários", href: "/superadmin/users", icon: Users },
      { label: "Super Admins", href: "/superadmin/admins", icon: KeyRound },
      { label: "WhatsApp", href: "/superadmin/whatsapp", icon: MessageCircle },
      { label: "Vendas", href: "/superadmin/vendas", icon: ShoppingCart },
      { label: "Auditoria", href: "/superadmin/audit", icon: ShieldCheck },
    ],
  },
];
