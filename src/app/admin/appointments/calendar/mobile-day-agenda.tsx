"use client";

import { shopNow } from "@/lib/shop-time";
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, Lock, Plus } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { sumDayRevenue } from "@/lib/day-revenue";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { BlockData } from "./appointment-block";
import { blockToDragSource, isMovableStatus, useTouchDropDialogs } from "./appointment-dnd";
import { TouchDraggable, dropTargetProps, type TouchDropTarget } from "./touch-drag";

export type DayAgendaItem = {
  block: BlockData;
  actions?: React.ReactNode;
  startTime: Date;
  endTime: Date;
};

const STATUS_BADGE_VARIANT: Record<string, "warning" | "accent" | "success" | "danger" | "muted"> = {
  PENDING: "warning",
  CONFIRMED: "accent",
  COMPLETED: "success",
  CANCELLED: "danger",
  NO_SHOW: "muted",
};

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const STATUS_BAR: Record<string, string> = {
  PENDING: "bg-warning",
  CONFIRMED: "bg-accent",
  COMPLETED: "bg-success",
  CANCELLED: "bg-danger",
  NO_SHOW: "bg-foreground-muted",
};

/** Índice do atendimento que importa agora: o em andamento ou, se nenhum, o próximo de hoje. */
function currentIndex(items: DayAgendaItem[]) {
  const now = shopNow().getTime();
  const running = items.findIndex((i) => i.startTime.getTime() <= now && now < i.endTime.getTime());
  return running !== -1 ? running : items.findIndex((i) => i.startTime.getTime() > now);
}

/**
 * Lista do dia no celular: uma linha compacta por agendamento (hora, cliente, serviço). Tocar abre as ações
 * (concluir e receber, confirmar, editar…) ali mesmo; segurar e arrastar muda o horário. Usada na visão de Dia
 * e, um dia embaixo do outro, na de Semana.
 */
function DayList({
  date,
  isToday,
  items,
  onTouchDrop,
}: {
  /** Dia (YYYY-MM-DD) desta lista — destino quando um agendamento é solto na área do dia. */
  date: string;
  isToday: boolean;
  items: DayAgendaItem[];
  onTouchDrop: (sourceId: string, target: TouchDropTarget) => void;
}) {
  const nowId = isToday ? items[currentIndex(items)]?.block.id : undefined;
  // undefined = ainda não tocou em nada: o atendimento de agora já vem aberto.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const openId = picked === undefined ? nowId : picked;

  const zoneProps = {
    ...dropTargetProps({ kind: "move", date }),
    className: "rounded-2xl data-[drop-hover=true]:ring-2 data-[drop-hover=true]:ring-secondary",
  };

  if (items.length === 0) {
    return (
      <div {...zoneProps}>
        <Card variant="solid" className="p-4 text-center text-sm text-foreground-muted">
          Nenhum agendamento neste dia.
        </Card>
      </div>
    );
  }

  return (
    <div {...zoneProps}>
      <Card variant="solid" className="divide-y overflow-hidden">
        {items.map((item) => {
          const { block } = item;
          const cancelled = block.status === "CANCELLED" || block.status === "NO_SHOW";
          const open = openId === block.id;
          const [start, end] = block.timeLabel.split("–");
          return (
            <TouchDraggable
              key={block.id}
              id={block.id}
              label={`${block.timeLabel} · ${block.customerName}`}
              enabled={isMovableStatus(block.status)}
              onDrop={onTouchDrop}
            >
              <div className={cn("relative bg-[var(--background-elevated)]", open && "bg-[var(--surface-subtle)]")}>
                <span aria-hidden className={cn("absolute inset-y-2 left-0 w-1 rounded-r-full", STATUS_BAR[block.status])} />
                <button
                  type="button"
                  onClick={() => setPicked(open ? null : block.id)}
                  aria-expanded={open}
                  className={cn("flex w-full items-center gap-3 py-2.5 pl-3.5 pr-3 text-left", cancelled && "opacity-55")}
                >
                  <span className="w-11 shrink-0 text-center tabular-nums">
                    <span className={cn("block text-sm font-semibold text-foreground", cancelled && "line-through")}>{start}</span>
                    <span className="block text-[11px] text-foreground-muted">{end}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-foreground">{block.customerName}</span>
                      {block.id === nowId && <span className="shrink-0 rounded-full bg-secondary-dark px-1.5 text-[10px] font-semibold leading-4 text-white">agora</span>}
                    </span>
                    <span className="block truncate text-xs text-foreground-muted">
                      {block.services}, com {block.professionalName}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {block.paidValue !== null && !cancelled ? (
                      <span className="text-sm font-semibold tabular-nums text-success">{formatCurrency(block.paidValue)}</span>
                    ) : (
                      <Badge variant={STATUS_BADGE_VARIANT[block.status] ?? "muted"}>{block.statusLabel}</Badge>
                    )}
                  </span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-foreground-muted transition-transform", open && "rotate-180")} aria-hidden />
                </button>
                {open && (
                  <div className="space-y-2.5 px-3.5 pb-3">
                    {block.notes && <p className="rounded-lg bg-secondary/10 px-2.5 py-1.5 text-xs text-foreground">📝 {block.notes}</p>}
                    <div className="[&>div]:justify-start [&_button]:h-10 [&_button]:text-sm">{item.actions}</div>
                  </div>
                )}
              </div>
            </TouchDraggable>
          );
        })}
      </Card>
    </div>
  );
}

/** Dica de como arrastar — só aparece se há algo que dê pra mover. */
function DragHint({ items }: { items: DayAgendaItem[] }) {
  if (!items.some((item) => isMovableStatus(item.block.status))) return null;
  return (
    <p className="text-xs text-foreground-muted">
      Toque para ver as ações. Segure e arraste para mudar o horário.
    </p>
  );
}

/** Visão de Dia no celular: faixa da semana (um toque troca o dia) + a lista do dia. */
export function MobileDayAgenda({
  date,
  dayLabel,
  isToday,
  week,
  prevHref,
  nextHref,
  todayHref,
  items,
  newHref,
  freeSlots,
  closed,
}: {
  /** Dia exibido (YYYY-MM-DD). */
  date: string;
  dayLabel: string;
  isToday: boolean;
  /** Os 7 dias da semana exibida. */
  week: { iso: string; href: string; number: number; selected: boolean; today: boolean; hasAppointments: boolean }[];
  /** Semana anterior / seguinte. */
  prevHref: string;
  nextHref: string;
  todayHref: string;
  items: DayAgendaItem[];
  /** Novo agendamento neste dia (sem horário definido). */
  newHref?: string;
  /** Horários livres (de um profissional específico) como botões de agendamento rápido. */
  freeSlots?: { label: string; href: string; time: string; professionalId: string }[];
  /** Ninguém atende neste dia. */
  closed?: boolean;
}) {
  const { onDrop, dialog } = useTouchDropDialogs(items.map((item) => blockToDragSource(item.block)));
  return (
    <div className="space-y-3 md:hidden">
      <div>
        <div className="flex items-center justify-between">
          <p className="text-base font-semibold text-foreground first-letter:uppercase">{dayLabel}</p>
          <div className="-mr-2 flex items-center">
            {!isToday && (
              <Link href={todayHref} className="flex h-9 items-center rounded-lg px-2 text-sm font-medium text-secondary-light">
                Hoje
              </Link>
            )}
            <Link href={prevHref} aria-label="Semana anterior" className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground-muted">
              <ChevronLeft className="h-5 w-5" />
            </Link>
            <Link href={nextHref} aria-label="Próxima semana" className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground-muted">
              <ChevronRight className="h-5 w-5" />
            </Link>
          </div>
        </div>
        <ul className="grid grid-cols-7 gap-1" aria-label="Dias da semana">
          {week.map((d, i) => (
            <li key={d.iso}>
              <Link
                href={d.href}
                aria-current={d.selected ? "date" : undefined}
                className={cn(
                  "flex h-14 flex-col items-center justify-center rounded-xl text-[11px] font-medium transition-colors active:scale-95",
                  d.selected ? "bg-secondary-dark text-white" : "text-foreground-muted active:bg-[var(--surface-subtle)]"
                )}
              >
                {WEEKDAYS[i]}
                <span className={cn("text-base font-semibold leading-5", !d.selected && (d.today ? "text-secondary-light" : "text-foreground"))}>{d.number}</span>
                <span aria-hidden className={cn("mt-0.5 h-1 w-1 rounded-full", d.hasAppointments && (d.selected ? "bg-white" : "bg-secondary"))} />
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {closed && <ClosedDayNote />}
      <DayList date={date} isToday={isToday} items={items} onTouchDrop={onDrop} />
      <DragHint items={items} />
      {dialog}
      <MobileDayRevenue items={items} />

      {newHref && <NewAppointmentLink href={newHref} />}
      {freeSlots && freeSlots.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-foreground-muted">Horários livres — toque para agendar (ou solte um agendamento aqui para mudar o horário)</p>
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {freeSlots.map((slot) => (
              <Link
                key={slot.href}
                href={slot.href}
                {...dropTargetProps({ kind: "move", date, time: slot.time, professionalId: slot.professionalId })}
                className="shrink-0 rounded-full border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-[var(--surface-subtle-hover)] data-[drop-hover=true]:border-secondary data-[drop-hover=true]:bg-secondary/25"
              >
                {slot.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Faturamento do dia por profissional (e o total) — fica logo abaixo dos cards, no fim do dia. */
function MobileDayRevenue({ items }: { items: DayAgendaItem[] }) {
  if (items.length === 0) return null;
  const byProfessional = new Map<string, DayAgendaItem[]>();
  for (const item of items) byProfessional.set(item.block.professionalName, [...(byProfessional.get(item.block.professionalName) ?? []), item]);
  const rows = [...byProfessional.entries()].map(([name, list]) => ({
    name,
    revenue: sumDayRevenue(list.map((i) => ({ status: i.block.status, paid: i.block.paidValue }))),
  }));
  const all = sumDayRevenue(items.map((i) => ({ status: i.block.status, paid: i.block.paidValue })));
  return (
    <Card variant="solid" className="space-y-2 p-4" aria-label="Faturamento do dia">
      <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">Faturamento do dia</p>
      {rows.map((row) => (
        <div key={row.name} className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-foreground">
            {row.name} <span className="text-xs text-foreground-muted">({row.revenue.count})</span>
          </span>
          <span className="font-semibold tabular-nums text-success">{formatCurrency(row.revenue.received)}</span>
        </div>
      ))}
      {rows.length > 1 && (
        <div className="flex items-baseline justify-between gap-2 border-t pt-2 text-sm">
          <span className="font-medium text-foreground">Total</span>
          <span className="font-semibold tabular-nums text-success">{formatCurrency(all.received)}</span>
        </div>
      )}
    </Card>
  );
}

function ClosedDayNote() {
  return (
    <p className="flex items-center gap-1.5 rounded-xl border border-dashed px-3 py-2 text-sm text-foreground-muted">
      <Lock className="h-3.5 w-3.5" /> Fechado neste dia
    </p>
  );
}

function NewAppointmentLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm text-secondary-light transition-colors hover:bg-[var(--surface-subtle-hover)]"
    >
      <Plus className="h-3.5 w-3.5" /> Novo agendamento neste dia
    </Link>
  );
}

export type WeekDaySection = {
  day: Date;
  dayLabel: string;
  isToday: boolean;
  items: DayAgendaItem[];
  /** Novo agendamento neste dia — ausente em dias passados. */
  newHref?: string;
  closed?: boolean;
};

/**
 * Visão de Semana no celular: um dia abaixo do outro (a navegação de
 * semana já está na barra do calendário, compartilhada com o desktop) —
 * cada dia com a mesma lista da visão de Dia.
 */
export function MobileWeekAgenda({ days }: { days: WeekDaySection[] }) {
  const allItems = days.flatMap((d) => d.items);
  const { onDrop, dialog } = useTouchDropDialogs(allItems.map((item) => blockToDragSource(item.block)));
  return (
    <div className="space-y-5 md:hidden">
      <DragHint items={allItems} />
      {dialog}
      {days.map((d) => (
        <div key={d.day.toISOString()}>
          <p
            className={cn(
              "mb-2 text-sm font-medium first-letter:uppercase",
              d.isToday ? "text-secondary-light" : "text-foreground"
            )}
          >
            {d.dayLabel}
          </p>
          {d.closed && <ClosedDayNote />}
          <DayList date={d.day.toISOString().slice(0, 10)} isToday={d.isToday} items={d.items} onTouchDrop={onDrop} />
          {d.newHref && (
            <div className="mt-2">
              <NewAppointmentLink href={d.newHref} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
