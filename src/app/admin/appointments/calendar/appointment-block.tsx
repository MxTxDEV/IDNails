"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgeCheck, Hand, Pencil, Repeat, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { updateAppointmentNotesAction } from "@/actions/appointments";
import { cn, formatCurrency } from "@/lib/utils";
import { MARK_COLOR, MARK_LABEL, type MarkKind } from "@/lib/day-marks";
import { MoveConfirmDialog, ResizeConfirmDialog, SwapConfirmDialog, isMovableStatus, useAppointmentSwapDnd, type DragSource } from "./appointment-dnd";
import { dropTargetProps, useLongPressDrag, type TouchDropTarget } from "./touch-drag";

export type ResizeConfig = {
  /** px por hora da grade — converte o arrastar em minutos. */
  hourHeight: number;
  /** Início do atendimento, em minutos desde a meia-noite. */
  startMinute: number;
  /** Até onde a grade vai (minutos desde a meia-noite): o limite de esticar. */
  maxEndMinute: number;
};

const RESIZE_STEP_MIN = 15;

export type BlockData = {
  id: string;
  /** Nulo = cliente avulso (sem cadastro) — não há perfil pra abrir. */
  customerId: string | null;
  customerName: string;
  /** Observação do agendamento (onde costuma ir o nome/detalhes de cliente avulso). */
  notes?: string | null;
  /** Faz parte de uma recorrência (série): id e descrição da frequência. */
  recurring?: { seriesId: string; label: string } | null;
  professionalName: string;
  services: string;
  status: string;
  statusLabel: string;
  timeLabel: string;
  /** Duração em minutos — usada pra desenhar o "fantasma" ao arrastar pra outro horário. */
  durationMin: number;
  price: string;
  /** Valor numérico (para somar o faturamento do dia). */
  priceValue: number;
  /** Soma dos pagamentos confirmados (nulo = ainda não pago). */
  paidValue: number | null;
  /** Quando o cliente confirmou pelo link do WhatsApp (ISO); nulo = ainda não confirmou. */
  clientConfirmedAt?: string | null;
  /** Dia marcado (feriado/folga/fora de expediente) que atinge este agendamento: pinta só o bloco dele. */
  markKind?: MarkKind | null;
};

/** Cor da faixa por status — segue a mesma semântica dos badges do sistema. */
const STATUS_STYLE: Record<string, string> = {
  PENDING: "border-l-warning bg-warning/[0.12] hover:bg-warning/[0.18]",
  CONFIRMED: "border-l-accent-light bg-accent/[0.14] hover:bg-accent/[0.2]",
  COMPLETED: "border-l-success bg-success/[0.12] hover:bg-success/[0.18]",
  CANCELLED: "border-l-danger bg-danger/[0.1] hover:bg-danger/[0.16]",
  NO_SHOW: "border-l-foreground-muted bg-[var(--surface-subtle)] hover:bg-[var(--surface-subtle-hover)]",
};

/**
 * Bloco de agendamento na grade. Ao clicar, abre um painel com os detalhes
 * e as MESMAS ações da lista (recebidas como `actions`, renderizadas no
 * servidor) — nenhuma regra de negócio é reimplementada aqui.
 */
export function AppointmentBlock({
  data,
  actions,
  style,
  compact = false,
  dense = false,
  resize,
}: {
  data: BlockData;
  actions?: React.ReactNode;
  style?: React.CSSProperties;
  /** Item de lista (visão de mês) em vez de bloco posicionado na grade. */
  compact?: boolean;
  /** Bloco curto demais para duas linhas — mostra só a linha principal. */
  dense?: boolean;
  /** Liga a bolinha de esticar o atendimento (só na grade de horas). */
  resize?: ResizeConfig;
}) {
  const [open, setOpen] = useState(false);
  const blockRouter = useRouter();
  // Esticar pela bolinha: enquanto arrasta (ou espera a confirmação) o bloco mostra a duração nova.
  const [resizing, setResizing] = useState(false);
  const [previewMin, setPreviewMin] = useState<number | null>(null);
  const [confirmMin, setConfirmMin] = useState<number | null>(null);
  const resizeFrom = useRef<{ y: number; duration: number } | null>(null);
  const cancelled = data.status === "CANCELLED" || data.status === "NO_SHOW";
  // Só pendente/confirmado se arrasta (trocar de horário) — concluído, cancelado e falta já aconteceram.
  const movable = isMovableStatus(data.status);
  const { dragging, dragOver, handlers, dialog } = useAppointmentSwapDnd(
    { id: data.id, customerName: data.customerName, timeLabel: data.timeLabel, professionalName: data.professionalName, durationMin: data.durationMin },
    movable
  );

  // Arrastar com o dedo (iPad/celular): segurar ~0,4 s "levanta" o bloco e aí é só arrastar — igual à mãozinha do mouse.
  const blockRef = useRef<HTMLDivElement>(null);
  const dragSource: DragSource = {
    id: data.id,
    customerName: data.customerName,
    timeLabel: data.timeLabel,
    professionalName: data.professionalName,
    durationMin: data.durationMin,
  };
  const [touchDrop, setTouchDrop] = useState<
    { kind: "swap"; target: DragSource } | { kind: "move"; to: Extract<TouchDropTarget, { kind: "move" }> } | null
  >(null);
  useLongPressDrag(blockRef, {
    id: data.id,
    label: `${data.timeLabel} ${data.customerName}`,
    enabled: movable,
    mouse: false, // o mouse já tem o arrastar nativo
    // Só a mãozinha arrasta com o dedo: segurar o corpo do bloco no iPad vira seleção de texto.
    longPress: false,
    handleSelector: "[data-drag-handle]",
    durationMin: data.durationMin,
    ignoreSelector: 'button, a, [role="separator"]',
    onDrop: (_sourceId, target) => {
      if (target.kind === "move") setTouchDrop({ kind: "move", to: target });
      else if (target.meta) setTouchDrop({ kind: "swap", target: target.meta as DragSource });
    },
  });

  const canResize = Boolean(resize) && movable && !compact;
  const previewHeight = resize && previewMin !== null ? Math.max(22, (previewMin / 60) * resize.hourHeight - 2) : null;

  function resizeStart(event: React.PointerEvent<HTMLElement>) {
    if (!resize) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeFrom.current = { y: event.clientY, duration: data.durationMin };
    setResizing(true);
    setPreviewMin(data.durationMin);
  }

  function resizeMove(event: React.PointerEvent<HTMLElement>) {
    if (!resize || !resizeFrom.current) return;
    const deltaMin = (event.clientY - resizeFrom.current.y) / (resize.hourHeight / 60);
    const wanted = Math.round((resizeFrom.current.duration + deltaMin) / RESIZE_STEP_MIN) * RESIZE_STEP_MIN;
    const max = Math.max(RESIZE_STEP_MIN, resize.maxEndMinute - resize.startMinute);
    setPreviewMin(Math.min(max, Math.max(RESIZE_STEP_MIN, wanted)));
  }

  function resizeEnd(event: React.PointerEvent<HTMLElement>) {
    if (!resizeFrom.current) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    resizeFrom.current = null;
    setResizing(false);
    if (previewMin !== null && previewMin !== data.durationMin) setConfirmMin(previewMin);
    else setPreviewMin(null);
  }

  const endLabel = resize && previewMin !== null ? minutesLabel(resize.startMinute + previewMin) : null;

  return (
    <>
      {/* div[role=button] e não <button>: o Firefox não deixa arrastar <button>. */}
      <div
        ref={blockRef}
        role="button"
        tabIndex={0}
        onClick={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        {...handlers}
        {...(movable ? dropTargetProps({ kind: "swap", id: data.id, meta: dragSource }) : {})}
        draggable={movable && !resizing && confirmMin === null}
        style={{ ...(previewHeight !== null ? { ...style, height: previewHeight, zIndex: 30 } : style), ...(movable ? { WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none" } : {}) }}
        aria-label={`${data.timeLabel} — ${data.customerName}, ${data.statusLabel}`}
        title={movable ? "Arraste sobre outro cliente para trocar, ou para um horário livre para mudar" : undefined}
        // Safari/iPad só respeita o prefixo: sem isso, tocar e segurar seleciona o texto do bloco.
        data-selectable="false"
        className={cn(
          "group overflow-hidden rounded-lg border-l-[3px] px-2 py-1 text-left transition-all",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60",
          STATUS_STYLE[data.status] ?? STATUS_STYLE.NO_SHOW,
          data.markKind && MARK_COLOR[data.markKind].block,
          cancelled && "opacity-60",
          // select-none: no iPad, segurar o dedo selecionava o texto em vez de levantar o bloco.
          movable && "cursor-grab select-none [-webkit-touch-callout:none] active:cursor-grabbing",
          dragging && "opacity-40",
          dragOver && "z-20 scale-[1.03] ring-2 ring-secondary",
          compact ? "w-full" : "absolute",
          resizing && "ring-2 ring-secondary"
        )}
      >
        <p className={cn("flex items-center gap-1 truncate text-[11px] font-semibold text-foreground", cancelled && "line-through")}>
          {data.recurring && <Repeat className="h-3 w-3 shrink-0 text-secondary-light" aria-label="Recorrente" />}
          {data.clientConfirmedAt && <BadgeCheck className="h-3 w-3 shrink-0 text-success" aria-label="Cliente confirmou" />}
          <span className="truncate">
            {data.timeLabel} {data.customerName}
          </span>
          {data.notes && dense && <span className="truncate font-normal italic text-foreground-muted">· {data.notes}</span>}
          {data.paidValue !== null && !cancelled && (
            <button
              type="button"
              draggable={false}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                blockRouter.push(`/admin/appointments/${data.id}/payment/edit`);
              }}
              onKeyDown={(event) => event.stopPropagation()}
              className={cn(
                "ml-auto flex shrink-0 items-center gap-0.5 rounded pl-1 font-bold tabular-nums text-success hover:bg-success/15 hover:underline",
                movable && dense && (canResize ? "mr-[4.5rem]" : "mr-9")
              )}
              title="Valor pago — clique para alterar"
            >
              ✓ {formatCurrency(data.paidValue)}
              <Pencil className="h-2.5 w-2.5 opacity-70" aria-hidden />
            </button>
          )}
        </p>
        {!compact && !dense && (
          <p className="truncate text-[10px] text-foreground-muted">
            {data.services} · {data.professionalName}
          </p>
        )}
        {data.notes && !dense && (
          <p className="flex items-center gap-1 truncate text-[10px] italic text-foreground">
            <StickyNote className="h-2.5 w-2.5 shrink-0 text-secondary-light" aria-hidden />
            <span className="truncate">{data.notes}</span>
          </p>
        )}
        {endLabel && (
          <span className="pointer-events-none absolute bottom-1 right-20 rounded bg-secondary-dark px-1 text-[10px] font-semibold text-white">até {endLabel}</span>
        )}
        {movable && (
          <span
            data-drag-handle
            role="button"
            tabIndex={-1}
            aria-label="Toque e arraste para mudar o horário ou trocar com outro cliente"
            title="Toque e arraste para mudar o horário"
            draggable={false}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className={cn(
              "absolute bottom-0.5 z-10 flex h-7 w-7 cursor-grab touch-none select-none items-center justify-center rounded-full border border-secondary/40 bg-white text-secondary-dark shadow active:cursor-grabbing",
              canResize ? "right-10" : "right-1"
            )}
          >
            <Hand className="h-4 w-4" aria-hidden />
          </span>
        )}
        {canResize && (
          <span
            role="separator"
            aria-label="Arraste para aumentar ou diminuir o tempo do atendimento"
            title="Arraste para baixo para aumentar o tempo do atendimento"
            draggable={false}
            onPointerDown={resizeStart}
            onPointerMove={resizeMove}
            onPointerUp={resizeEnd}
            onPointerCancel={resizeEnd}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className="absolute bottom-0 right-1 z-10 flex h-4 w-8 cursor-ns-resize touch-none items-end justify-center"
          >
            <span className="mb-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-secondary shadow transition-transform group-hover:scale-125" />
          </span>
        )}
      </div>

      {confirmMin !== null && resize && (
        <ResizeConfirmDialog
          source={{ id: data.id, customerName: data.customerName, timeLabel: data.timeLabel, professionalName: data.professionalName, durationMin: data.durationMin }}
          startMinute={resize.startMinute}
          newDurationMin={confirmMin}
          onClose={() => {
            setConfirmMin(null);
            setPreviewMin(null);
          }}
          onDone={() => {
            setConfirmMin(null);
            setPreviewMin(null);
          }}
        />
      )}

      {dialog}

      {touchDrop?.kind === "swap" && <SwapConfirmDialog source={dragSource} target={touchDrop.target} onClose={() => setTouchDrop(null)} />}
      {touchDrop?.kind === "move" && (
        <MoveConfirmDialog
          origin={dragSource}
          to={{ date: touchDrop.to.date, time: touchDrop.to.time, professionalId: touchDrop.to.professionalId, professionalName: touchDrop.to.professionalName }}
          onClose={() => setTouchDrop(null)}
        />
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="glass-strong relative z-10 w-full max-w-sm rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg font-semibold text-foreground">{data.customerName}</p>
                <p className="text-sm text-foreground-muted">{data.timeLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-1 text-sm text-foreground-muted hover:bg-[var(--surface-subtle-hover)]"
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>

            <dl className="mt-4 space-y-1.5 text-sm">
              <Row label="Serviços" value={data.services} />
              <Row label="Profissional" value={data.professionalName} />
              <Row label="Valor" value={data.price} />
              {data.paidValue !== null && <Row label="Pago" value={formatCurrency(data.paidValue)} />}
              <Row label="Status" value={data.statusLabel} />
              {data.markKind && <Row label="Dia" value={MARK_LABEL[data.markKind]} />}
              {(data.status === "PENDING" || data.status === "CONFIRMED") && (
                <Row
                  label="Cliente"
                  value={
                    data.clientConfirmedAt
                      ? `✅ Confirmou em ${new Date(data.clientConfirmedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}`
                      : "Ainda não confirmou pelo link"
                  }
                />
              )}
              {data.recurring && (
                <div className="flex justify-between gap-4">
                  <dt className="shrink-0 text-foreground-muted">Recorrência</dt>
                  <dd className="text-right text-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Repeat className="h-3 w-3 text-secondary-light" /> {data.recurring.label}
                    </span>
                    <Link href={`/admin/recurring-appointments/${data.recurring.seriesId}`} className="block text-xs text-secondary-light hover:underline">
                      Ver recorrência
                    </Link>
                  </dd>
                </div>
              )}
            </dl>

            <NotesEditor appointmentId={data.id} notes={data.notes ?? ""} />

            {actions && <div className="mt-4 border-t pt-4">{actions}</div>}

            {data.customerId ? (
              <Link
                href={`/admin/customers/${data.customerId}`}
                className="mt-4 inline-block text-sm text-secondary-light hover:underline"
              >
                Ver perfil do cliente
              </Link>
            ) : (
              <p className="mt-4 text-xs text-foreground-muted">Cliente avulso — sem cadastro.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-foreground-muted">{label}</dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

/** Observação do agendamento, editável na hora (ex: o nome do filho quando só o pai tem cadastro). */
function NotesEditor({ appointmentId, notes }: { appointmentId: string; notes: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(notes);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await updateAppointmentNotesAction(appointmentId, value);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Observação salva.");
      setEditing(false);
      router.refresh();
    });
  }

  if (!editing) {
    return (
      <div className="mt-3 rounded-xl border bg-[var(--surface-subtle)] p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-foreground-muted">
            <StickyNote className="h-3.5 w-3.5" /> Observação
          </span>
          <button type="button" onClick={() => { setValue(notes); setEditing(true); }} className="flex items-center gap-1 text-xs text-secondary-light hover:underline">
            <Pencil className="h-3 w-3" /> {notes ? "Editar" : "Adicionar"}
          </button>
        </div>
        {notes && <p className="mt-1 whitespace-pre-wrap text-foreground">{notes}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl border bg-[var(--surface-subtle)] p-3">
      <label htmlFor={`notes-${appointmentId}`} className="text-sm text-foreground-muted">Observação</label>
      <textarea
        id={`notes-${appointmentId}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={3}
        maxLength={500}
        autoFocus
        placeholder="Ex.: manicure da filha Ana"
        className="w-full rounded-lg border bg-transparent p-2 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60"
      />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setEditing(false)} disabled={pending} className="rounded-lg px-3 py-1 text-xs text-foreground-muted hover:bg-[var(--surface-subtle-hover)]">
          Cancelar
        </button>
        <button type="button" onClick={save} disabled={pending} className="rounded-lg bg-secondary px-3 py-1 text-xs font-medium text-white disabled:opacity-60">
          {pending ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </div>
  );
}

function minutesLabel(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
