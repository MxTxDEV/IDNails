"use client";

import { useEffect, useRef, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { minutesToHHMM } from "@/lib/quick-slots";

/**
 * Arrastar com o dedo (celular/tablet) — e com o mouse, quando o computador cai no layout de cards (janela estreita). O arrastar nativo do navegador (HTML5)
 * não funciona de forma confiável com toque, então aqui é um "segurar e
 * arrastar": segure o card ~0,4 s (vibra de leve), e então arraste — soltar em
 * cima de outro card troca os dois; soltar numa área de dia/horário muda o horário.
 *
 * Antes de segurar, mexer o dedo é rolagem normal (a página e o carrossel
 * continuam rolando). Depois de ativar, a rolagem é travada e só o arrastar vale.
 *
 * Os alvos se declaram no HTML com data-attributes (ver `dropTargetProps`), e o
 * componente que recebe o drop decide o que fazer — este arquivo só detecta.
 */

export type TouchDropTarget =
  | { kind: "swap"; id: string; /** Dados do agendamento-alvo (a grade da tela larga os lê direto do elemento). */ meta?: unknown }
  | { kind: "move"; date: string; time?: string; professionalId?: string; professionalName?: string };

/** Coluna da grade de horas: o horário de soltura sai da posição do dedo (de 15 em 15 min). */
export type GridZone = { startHour: number; hourHeight: number };

const LONG_PRESS_MS = 400;
const MOVE_TOLERANCE_PX = 10;
const MOUSE_DRAG_THRESHOLD_PX = 6;
const EDGE_SCROLL_ZONE_PX = 72;
const EDGE_SCROLL_STEP_PX = 14;
const TARGET_SELECTOR = "[data-touch-drop]";
const GRID_SNAP_MINUTES = 15;

/** Atributos que transformam um elemento em alvo de drop (cola com {...dropTargetProps(...)}). */
export function dropTargetProps(target: TouchDropTarget, grid?: GridZone) {
  if (target.kind === "swap") {
    return {
      "data-touch-drop": "swap",
      "data-drop-id": target.id,
      "data-drop-meta": target.meta === undefined ? undefined : JSON.stringify(target.meta),
    } as const;
  }
  return {
    "data-touch-drop": "move",
    "data-drop-date": target.date,
    "data-drop-time": target.time,
    "data-drop-professional": target.professionalId,
    "data-drop-professional-name": target.professionalName,
    "data-drop-grid-start": grid?.startHour,
    "data-drop-grid-hh": grid?.hourHeight,
  } as const;
}

function readTarget(node: HTMLElement): TouchDropTarget | null {
  const { touchDrop, dropId, dropMeta, dropDate, dropTime, dropProfessional, dropProfessionalName } = node.dataset;
  if (touchDrop === "swap" && dropId) {
    let meta: unknown;
    try {
      meta = dropMeta ? JSON.parse(dropMeta) : undefined;
    } catch {
      meta = undefined;
    }
    return { kind: "swap", id: dropId, meta };
  }
  if (touchDrop === "move" && dropDate) {
    return { kind: "move", date: dropDate, time: dropTime || undefined, professionalId: dropProfessional || undefined, professionalName: dropProfessionalName || undefined };
  }
  return null;
}

/** Alvo sob o dedo — ignora o próprio card de origem e sobe até a área (dia) que o contém. */
function targetAt(x: number, y: number, sourceId: string): { node: HTMLElement; target: TouchDropTarget } | null {
  let node = document.elementFromPoint(x, y)?.closest<HTMLElement>(TARGET_SELECTOR) ?? null;
  while (node) {
    const target = readTarget(node);
    if (target && !(target.kind === "swap" && target.id === sourceId)) return { node, target };
    node = node.parentElement?.closest<HTMLElement>(TARGET_SELECTOR) ?? null;
  }
  return null;
}

/** Alvo sob o dedo; em coluna da grade de horas, já com o horário calculado pela posição. */
function resolveHit(x: number, y: number, sourceId: string, grabOffsetPx: number) {
  const hit = targetAt(x, y, sourceId);
  if (!hit || hit.target.kind !== "move") return hit ? { ...hit, minute: null as number | null } : null;
  const { dropGridStart, dropGridHh } = hit.node.dataset;
  if (dropGridStart === undefined || dropGridHh === undefined) return { ...hit, minute: null as number | null };
  const startMinute = Number(dropGridStart) * 60;
  const rect = hit.node.getBoundingClientRect();
  const raw = startMinute + (y - rect.top - grabOffsetPx) / (Number(dropGridHh) / 60);
  const minute = Math.max(startMinute, Math.round(raw / GRID_SNAP_MINUTES) * GRID_SNAP_MINUTES);
  return { node: hit.node, target: { ...hit.target, time: minutesToHHMM(minute) }, minute };
}

/**
 * "Segurar e arrastar" para um elemento (celular/iPad; e o mouse, quando `mouse` está ligado):
 * segura ~0,4 s → o item "levanta" (vibra, fica translúcido, uma etiqueta segue o dedo) e aí é só arrastar.
 * Soltar em cima de outro agendamento = trocar; soltar numa coluna da grade = mudar o horário.
 * Antes de segurar, mexer o dedo é rolagem normal.
 */
export function useLongPressDrag(
  ref: RefObject<HTMLElement | null>,
  {
    id,
    label,
    enabled,
    onDrop,
    mouse = true,
    durationMin,
    ignoreSelector,
    handleSelector,
    longPress = true,
  }: {
    id: string;
    label: string;
    enabled: boolean;
    onDrop: (sourceId: string, target: TouchDropTarget) => void;
    /** Mouse arrasta sem segurar (layout de cards em janela estreita). Na grade larga o mouse já tem o arrastar nativo. */
    mouse?: boolean;
    /** Duração do atendimento: dimensiona a prévia do horário na grade. */
    durationMin?: number;
    /** Partes do elemento que NÃO iniciam o arrastar (botões, bolinha de esticar). */
    ignoreSelector?: string;
    /** Mãozinha: tocar nela já levanta e arrasta, sem precisar segurar. */
    handleSelector?: string;
    /** Segurar o corpo do item também arrasta (padrão). Desligado, só a mãozinha arrasta. */
    longPress?: boolean;
  }
) {
  const dropRef = useRef(onDrop);
  useEffect(() => {
    dropRef.current = onDrop;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let scrollTimer: ReturnType<typeof setInterval> | null = null;
    let active = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let grabOffsetPx = 0;
    let ghost: HTMLDivElement | null = null;
    let preview: HTMLDivElement | null = null;
    let hovered: HTMLElement | null = null;
    let restoreDraggable = false;

    function setHovered(next: HTMLElement | null) {
      if (hovered === next) return;
      hovered?.removeAttribute("data-drop-hover");
      hovered = next;
      hovered?.setAttribute("data-drop-hover", "true");
    }

    function removePreview() {
      preview?.remove();
      preview = null;
    }

    function refreshHover() {
      const hit = resolveHit(lastX, lastY, id, grabOffsetPx);
      if (ghost) {
        ghost.style.left = `${lastX}px`;
        ghost.style.top = `${lastY}px`;
        const time = hit?.target.kind === "move" ? hit.target.time : undefined;
        ghost.textContent = time ? `${label} → ${time}` : label;
      }
      // Coluna da grade: mostra o espaço onde o atendimento vai cair (faixa tracejada).
      if (hit && hit.minute !== null && hit.target.kind === "move") {
        const startHour = Number(hit.node.dataset.dropGridStart);
        const hourHeight = Number(hit.node.dataset.dropGridHh);
        if (!preview || preview.parentElement !== hit.node) {
          removePreview();
          preview = document.createElement("div");
          preview.setAttribute("aria-hidden", "true");
          Object.assign(preview.style, {
            position: "absolute",
            left: "2px",
            right: "2px",
            zIndex: "10",
            pointerEvents: "none",
            borderRadius: "6px",
            border: "2px dashed var(--secondary)",
            background: "color-mix(in srgb, var(--secondary) 15%, transparent)",
          } satisfies Partial<CSSStyleDeclaration>);
          hit.node.appendChild(preview);
        }
        preview.style.top = `${((hit.minute - startHour * 60) / 60) * hourHeight}px`;
        preview.style.height = `${Math.max(18, ((durationMin ?? 30) / 60) * hourHeight)}px`;
        setHovered(null);
      } else {
        removePreview();
        setHovered(hit?.node ?? null);
      }
    }

    function cleanup() {
      if (timer) clearTimeout(timer);
      if (scrollTimer) clearInterval(scrollTimer);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      timer = scrollTimer = null;
      ghost?.remove();
      ghost = null;
      removePreview();
      setHovered(null);
      if (active) {
        el!.style.opacity = "";
        el!.style.transform = "";
        el!.style.boxShadow = "";
      }
      active = false;
    }

    function activate() {
      active = true;
      grabOffsetPx = lastY - el!.getBoundingClientRect().top;
      navigator.vibrate?.(20);
      // "Suspende" o item: some um pouco no lugar de origem enquanto a etiqueta anda com o dedo.
      el!.style.opacity = "0.4";
      ghost = document.createElement("div");
      ghost.textContent = label;
      Object.assign(ghost.style, {
        position: "fixed",
        zIndex: "100",
        pointerEvents: "none",
        transform: "translate(-50%, -140%)",
        maxWidth: "75vw",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        padding: "6px 12px",
        borderRadius: "9999px",
        background: "var(--secondary-dark, #be185d)",
        color: "#fff",
        fontSize: "13px",
        fontWeight: "600",
        boxShadow: "0 8px 24px rgba(0,0,0,.35)",
      } satisfies Partial<CSSStyleDeclaration>);
      document.body.appendChild(ghost);
      refreshHover();
      // Perto da borda da tela, rola a página sozinho pra alcançar dias/horários mais longe.
      scrollTimer = setInterval(() => {
        if (lastY < EDGE_SCROLL_ZONE_PX) window.scrollBy(0, -EDGE_SCROLL_STEP_PX);
        else if (lastY > window.innerHeight - EDGE_SCROLL_ZONE_PX) window.scrollBy(0, EDGE_SCROLL_STEP_PX);
        else return;
        refreshHover();
      }, 16);
    }

    function ignored(event: Event) {
      return Boolean(ignoreSelector && (event.target as Element).closest(ignoreSelector));
    }

    // Toque na tela: o arrastar nativo (HTML5) do navegador disputa o segurar (no iPad ele "levanta" o
    // elemento ou seleciona o texto). Com o dedo desligamos o nativo; com o mouse ele volta.
    function onPointerDown(event: PointerEvent) {
      if (event.pointerType === "mouse" || el!.getAttribute("draggable") !== "true") return;
      el!.setAttribute("draggable", "false");
      restoreDraggable = true;
    }

    function onPointerEnd() {
      if (!restoreDraggable) return;
      restoreDraggable = false;
      el!.setAttribute("draggable", "true");
    }

    function onTouchStart(event: TouchEvent) {
      if (event.touches.length !== 1) return cleanup();
      const onHandle = Boolean(handleSelector && (event.target as Element).closest(handleSelector));
      if (!onHandle && (!longPress || ignored(event))) return cleanup();
      const touch = event.touches[0];
      startX = lastX = touch.clientX;
      startY = lastY = touch.clientY;
      if (onHandle) {
        // Mãozinha: levanta já no toque. preventDefault impede de selecionar texto, rolar ou abrir o menu do toque longo.
        if (event.cancelable) event.preventDefault();
        activate();
        return;
      }
      timer = setTimeout(activate, LONG_PRESS_MS);
    }

    function onTouchMove(event: TouchEvent) {
      const touch = event.touches[0];
      lastX = touch.clientX;
      lastY = touch.clientY;
      if (!active) {
        // Mexeu antes de segurar o suficiente: é rolagem, não arrastar.
        if (Math.hypot(lastX - startX, lastY - startY) > MOVE_TOLERANCE_PX) cleanup();
        return;
      }
      if (event.cancelable) event.preventDefault(); // trava a rolagem enquanto arrasta
      refreshHover();
    }

    function onTouchEnd(event: TouchEvent) {
      const wasActive = active;
      // Encostou na mãozinha e soltou sem arrastar: não propõe nada.
      const moved = Math.hypot(lastX - startX, lastY - startY) > MOVE_TOLERANCE_PX;
      const hit = wasActive && moved ? resolveHit(lastX, lastY, id, grabOffsetPx) : null;
      cleanup();
      if (!wasActive) return;
      if (event.cancelable) event.preventDefault(); // não deixa virar clique em algum botão do card
      if (hit) dropRef.current(id, hit.target);
    }

    // Mouse (janela estreita no computador cai no layout de cards): arrasta direto, sem precisar segurar.
    function onMouseDown(event: MouseEvent) {
      if (event.button !== 0 || (event.target as Element).closest("button, a, input, select, textarea, label")) return;
      startX = lastX = event.clientX;
      startY = lastY = event.clientY;
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    }

    function onMouseMove(event: MouseEvent) {
      lastX = event.clientX;
      lastY = event.clientY;
      if (!active) {
        if (Math.hypot(lastX - startX, lastY - startY) <= MOUSE_DRAG_THRESHOLD_PX) return;
        activate();
      }
      event.preventDefault(); // sem selecionar texto enquanto arrasta
      refreshHover();
    }

    function onMouseUp() {
      const wasActive = active;
      const hit = wasActive ? resolveHit(lastX, lastY, id, grabOffsetPx) : null;
      cleanup();
      if (!wasActive) return;
      // O clique que o navegador gera ao soltar não deve abrir/ativar nada no card.
      window.addEventListener("click", (clickEvent) => clickEvent.stopPropagation(), { capture: true, once: true });
      if (hit) dropRef.current(id, hit.target);
    }

    // O segurar não pode abrir menu de contexto nem selecionar texto.
    const onContextMenu = (event: Event) => event.preventDefault();

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointerup", onPointerEnd);
    el.addEventListener("pointercancel", onPointerEnd);
    el.addEventListener("touchstart", onTouchStart, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: false });
    el.addEventListener("touchcancel", cleanup);
    if (mouse) el.addEventListener("mousedown", onMouseDown);
    el.addEventListener("contextmenu", onContextMenu);
    return () => {
      cleanup();
      onPointerEnd();
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointerup", onPointerEnd);
      el.removeEventListener("pointercancel", onPointerEnd);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", cleanup);
      el.removeEventListener("mousedown", onMouseDown);
      el.removeEventListener("contextmenu", onContextMenu);
    };
  }, [ref, id, label, enabled, mouse, durationMin, ignoreSelector, handleSelector, longPress]);
}

/** Envolve um card: ele vira origem do arrastar (segurar) e, ao mesmo tempo, alvo de troca. */
export function TouchDraggable({
  id,
  label,
  enabled,
  onDrop,
  className,
  children,
}: {
  id: string;
  label: string;
  enabled: boolean;
  onDrop: (sourceId: string, target: TouchDropTarget) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLongPressDrag(ref, { id, label, enabled, onDrop });

  return (
    <div
      ref={ref}
      {...(enabled ? dropTargetProps({ kind: "swap", id }) : {})}
      className={cn(
        "rounded-2xl transition-shadow data-[drop-hover=true]:ring-2 data-[drop-hover=true]:ring-secondary",
        enabled && "select-none [-webkit-touch-callout:none]",
        className
      )}
    >
      {children}
    </div>
  );
}
