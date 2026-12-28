import { hhmmToMinutes, type Interval } from "@/lib/quick-slots";

/**
 * Dias marcados na agenda (feriado, folga, fora de expediente e compromisso) — parte PURA (sem banco), usada pelo
 * motor de disponibilidade, pelo calendário e pela tela de marcação.
 *
 * COMPROMISSO (`REMINDER` no banco; antes se chamava "lembrete") é uma anotação na agenda (nome, dia e, se
 * quiser, o horário). Por padrão não fecha nada. Com horário de início e fim e `blocksSlot` ligado, ele BLOQUEIA
 * essa janela como o "fora de expediente": ninguém agenda ali, para a manicure toda ou para o profissional da
 * marca. Vários compromissos podem existir no mesmo dia.
 */

export const MARK_KINDS = ["HOLIDAY", "DAY_OFF", "OUT_OF_HOURS", "REMINDER"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export const MARK_LABEL: Record<MarkKind, string> = {
  HOLIDAY: "Feriado",
  DAY_OFF: "Folga",
  OUT_OF_HOURS: "Fora de expediente",
  REMINDER: "Compromisso",
};

export const MARK_HINT: Record<MarkKind, string> = {
  HOLIDAY: "A manicure não abre. Ninguém consegue agendar nesse dia.",
  DAY_OFF: "Folga da manicure toda ou de um profissional específico.",
  OUT_OF_HOURS: "Dia ou horário fora do expediente (evento, manutenção, reunião…).",
  REMINDER: "Seu compromisso na agenda (dentista, reunião, fornecedor…). Com início e fim, pode bloquear esse horário para ninguém agendar.",
};

/** Feriado, folga e fora de expediente sempre fecham a agenda; compromisso só quando está marcado para bloquear. */
export const isBlockingKind = (kind: string) => kind !== "REMINDER";

/** Esta marca fecha a agenda? Compromisso só fecha se `blocksSlot` está ligado e há janela (início e fim). */
export const isBlockingMark = (mark: Pick<MarkLike, "kind" | "blocksSlot" | "startTime" | "endTime">) =>
  isBlockingKind(mark.kind) || (Boolean(mark.blocksSlot) && hasWindow(mark));

/** Cores de cada tipo (mini calendário, calendário e legenda) — as mesmas em todo lugar. */
export const MARK_COLOR: Record<MarkKind, { dot: string; cell: string; chip: string; text: string; ring: string; top: string; fill: string; band: string; block: string; row: string }> = {
  HOLIDAY: { dot: "bg-red-500", cell: "bg-red-500/25 ring-1 ring-red-500/50", chip: "border-red-500/50 bg-red-500/15 text-red-700", text: "text-red-700", ring: "ring-red-500", top: "border-t-[3px] border-t-red-500", fill: "bg-red-500/[0.18]", band: "bg-red-500/[0.28] border-y border-red-500/60", block: "border-l-red-500 bg-red-500/30 hover:bg-red-500/40", row: "bg-red-500/[0.16] hover:bg-red-500/[0.22] shadow-[inset_4px_0_0_0_var(--color-red-500)]" },
  DAY_OFF: { dot: "bg-sky-500", cell: "bg-sky-500/25 ring-1 ring-sky-500/50", chip: "border-sky-500/50 bg-sky-500/15 text-sky-700", text: "text-sky-700", ring: "ring-sky-500", top: "border-t-[3px] border-t-sky-500", fill: "bg-sky-500/[0.18]", band: "bg-sky-500/[0.28] border-y border-sky-500/60", block: "border-l-sky-500 bg-sky-500/30 hover:bg-sky-500/40", row: "bg-sky-500/[0.16] hover:bg-sky-500/[0.22] shadow-[inset_4px_0_0_0_var(--color-sky-500)]" },
  OUT_OF_HOURS: {
    dot: "bg-violet-500",
    cell: "bg-violet-500/25 ring-1 ring-violet-500/50",
    chip: "border-violet-500/50 bg-violet-500/15 text-violet-700",
    text: "text-violet-700",
    ring: "ring-violet-500",
    top: "border-t-[3px] border-t-violet-500",
    fill: "bg-violet-500/[0.18]",
    band: "bg-violet-500/[0.28] border-y border-violet-500/60",
    block: "border-l-violet-500 bg-violet-500/30 hover:bg-violet-500/40",
    row: "bg-violet-500/[0.16] hover:bg-violet-500/[0.22] shadow-[inset_4px_0_0_0_var(--color-violet-500)]",
  },
  REMINDER: {
    dot: "bg-amber-500",
    cell: "bg-amber-500/25 ring-1 ring-amber-500/50",
    chip: "border-amber-500/50 bg-amber-500/15 text-amber-700",
    text: "text-amber-700",
    ring: "ring-amber-500",
    top: "border-t-[3px] border-t-amber-500",
    fill: "bg-amber-500/[0.18]",
    band: "bg-amber-500/[0.28] border-y border-amber-500/60",
    block: "border-l-amber-500 bg-amber-500/30 hover:bg-amber-500/40",
    row: "bg-amber-500/[0.16] hover:bg-amber-500/[0.22] shadow-[inset_4px_0_0_0_var(--color-amber-500)]",
  },
};

/**
 * Repetição do compromisso: toda semana (a cada 7 dias, no mesmo dia da semana) ou todo mês (no mesmo dia do
 * mês; em mês sem esse dia, como 31 em abril, vale o último dia do mês). Não há linha por ocorrência: a regra
 * fica numa marca só e as datas são calculadas na hora de mostrar (ver `occurrencesInRange`).
 */
export const RECURRENCES = ["WEEKLY", "MONTHLY"] as const;
export type Recurrence = (typeof RECURRENCES)[number];
export const RECURRENCE_LABEL: Record<Recurrence, string> = { WEEKLY: "Toda semana", MONTHLY: "Todo mês" };
export const isRecurrence = (value: string | null | undefined): value is Recurrence => !!value && (RECURRENCES as readonly string[]).includes(value);

export type RecurrenceRule = {
  /** YYYY-MM-DD — data em que começa; a repetição conta a partir dela. */
  date: string;
  recurrence: string | null;
  /** YYYY-MM-DD — última data em que ainda vale (inclusive); null = sem fim. */
  recurrenceEnd: string | null;
  /** Datas YYYY-MM-DD apagadas só daquele dia. */
  skipDates: string[];
};

const DAY_MS = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00.000Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Datas (YYYY-MM-DD) em que a regra cai dentro de [from, to) — `to` exclusivo. Sem repetição: só a própria data. */
export function occurrencesInRange(rule: RecurrenceRule, from: string, to: string): string[] {
  const start = toMs(rule.date);
  const lo = Math.max(toMs(from), start);
  const hi = Math.min(toMs(to), rule.recurrenceEnd ? toMs(rule.recurrenceEnd) + DAY_MS : Infinity);
  if (hi <= lo) return [];
  const skip = new Set(rule.skipDates);
  const out: string[] = [];

  if (!isRecurrence(rule.recurrence)) {
    return start >= toMs(from) && start < toMs(to) && !skip.has(rule.date) ? [rule.date] : [];
  }
  if (rule.recurrence === "WEEKLY") {
    const first = start + Math.ceil((lo - start) / (7 * DAY_MS)) * 7 * DAY_MS;
    for (let t = first; t < hi; t += 7 * DAY_MS) if (!skip.has(toIso(t))) out.push(toIso(t));
    return out;
  }
  // MONTHLY: mesmo dia do mês; mês curto usa o último dia.
  const anchorDay = new Date(start).getUTCDate();
  const cursor = new Date(lo);
  let year = cursor.getUTCFullYear();
  let month = cursor.getUTCMonth();
  for (let guard = 0; guard < 600; guard++) {
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const t = Date.UTC(year, month, Math.min(anchorDay, lastDay));
    if (t >= hi) break;
    if (t >= lo && !skip.has(toIso(t))) out.push(toIso(t));
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return out;
}

/** Próxima data (a partir de `fromIso`, inclusive) em que a regra cai; null se já acabou. */
export function nextOccurrence(rule: RecurrenceRule, fromIso: string): string | null {
  // Procura em janelas crescentes (um mês, depois um ano, depois 10 anos) — a regra repete no máximo uma vez por semana.
  for (const days of [62, 400, 3700]) {
    const found = occurrencesInRange(rule, fromIso, toIso(toMs(fromIso) + days * DAY_MS));
    if (found.length > 0) return found[0];
    if (rule.recurrenceEnd && rule.recurrenceEnd < fromIso) return null;
  }
  return null;
}

export type MarkLike = {
  kind: string;
  professionalId: string | null;
  title: string | null;
  startTime: string | null;
  endTime: string | null;
  /** Compromisso que se repete (WEEKLY | MONTHLY): o texto ganha o sinal ↻. */
  recurrence?: string | null;
  /** Compromisso que bloqueia o horário (só vale com início e fim). */
  blocksSlot?: boolean;
  /** Compromisso privado: o motivo mostrado a outras pessoas não revela o nome. */
  isPrivate?: boolean;
};

export const isMarkKind = (value: string): value is MarkKind => (MARK_KINDS as readonly string[]).includes(value);

/** Tem janela de horário (só "fora de expediente" fecha uma janela); sem janela = dia inteiro. */
export const hasWindow = (mark: Pick<MarkLike, "startTime" | "endTime">) => Boolean(mark.startTime && mark.endTime);

/** Texto curto: "Feriado — Finados", "Folga", "Fora de expediente — Manutenção (14:00–18:00)". */
export function markReason(mark: MarkLike): string {
  const label = isMarkKind(mark.kind) ? MARK_LABEL[mark.kind] : "Dia marcado";
  const title = mark.title?.trim();
  // Compromisso pode ter só a hora ("14:00"); os demais, a janela completa.
  const window = hasWindow(mark) ? ` (${mark.startTime}–${mark.endTime})` : mark.kind === "REMINDER" && mark.startTime ? ` (${mark.startTime})` : "";
  return `${label}${title ? ` — ${title}` : ""}${window}${isRecurrence(mark.recurrence) ? " ↻" : ""}`;
}

export const appliesToProfessional = (mark: Pick<MarkLike, "professionalId">, professionalId: string) => mark.professionalId === null || mark.professionalId === professionalId;

/** O que as marcas aplicáveis a UM profissional naquele dia fecham: o dia todo (com o motivo) e/ou janelas. */
export function closuresFor(marks: MarkLike[], professionalId: string): { wholeDay: string | null; windows: (Interval & { reason: string; kind: string })[] } {
  let wholeDay: string | null = null;
  const windows: (Interval & { reason: string; kind: string })[] = [];
  for (const mark of marks) {
    if (!isBlockingMark(mark)) continue;
    if (!appliesToProfessional(mark, professionalId)) continue;
    if (hasWindow(mark)) {
      // O motivo aparece para quem vê a agenda do profissional: compromisso privado não revela o nome.
      const reason = markReason(mark.isPrivate ? { ...mark, title: null } : mark);
      windows.push({ start: hhmmToMinutes(mark.startTime as string), end: hhmmToMinutes(mark.endTime as string), reason, kind: mark.kind });
    } else {
      wholeDay = wholeDay ?? markReason(mark);
    }
  }
  return { wholeDay, windows };
}

/** O tipo que "manda" na cor do dia quando há mais de um: feriado > folga > fora de expediente > compromisso. */
export function dominantKind(marks: Pick<MarkLike, "kind">[]): MarkKind | null {
  for (const kind of MARK_KINDS) if (marks.some((m) => m.kind === kind)) return kind;
  return null;
}

/** Erro (pt-BR) se a janela "fora de expediente" não faz sentido; null se ok. */
export function validateMarkWindow(startTime: string | null | undefined, endTime: string | null | undefined): string | null {
  if (!startTime && !endTime) return null;
  if (!startTime || !endTime) return "Informe o início e o fim do horário (ou deixe os dois em branco para o dia todo).";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) return "Horário inválido.";
  if (hhmmToMinutes(endTime) <= hhmmToMinutes(startTime)) return "O fim precisa ser depois do início.";
  return null;
}

/**
 * Erro (pt-BR) se o horário do compromisso não faz sentido; null se ok. Diferente do "fora de expediente", aqui o
 * horário é opcional e pode ser só o início ("14:00"); com fim, ele precisa ser depois do início.
 */
export function validateReminderTime(startTime: string | null | undefined, endTime: string | null | undefined, blocks = false): string | null {
  if (blocks && (!startTime || !endTime)) return "Para bloquear o horário, informe o início e o fim.";
  if (!startTime && !endTime) return null;
  if (!startTime) return "Informe o horário de início (ou deixe em branco para o dia todo).";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) return "Horário inválido.";
  if (!endTime) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) return "Horário inválido.";
  if (hhmmToMinutes(endTime) <= hhmmToMinutes(startTime)) return "O fim precisa ser depois do início.";
  return null;
}

/**
 * Qual marca (feriado / folga / fora de expediente) atinge UM agendamento — é ela que pinta só a linha/bloco dele.
 * Vale a marca da manicure toda ou do profissional dele; marca com horário só conta se o atendimento encosta nessa janela.
 * Se mais de uma atinge, manda: feriado > folga > fora de expediente.
 */
export function markKindForAppointment(
  marks: MarkLike[] | undefined,
  appt: { professionalId: string; startMin: number; endMin: number }
): MarkKind | null {
  if (!marks?.length) return null;
  const hit = marks.filter((m) => {
    if (!isBlockingMark(m)) return false;
    if (!appliesToProfessional(m, appt.professionalId)) return false;
    if (!hasWindow(m)) return true;
    const start = hhmmToMinutes(m.startTime as string);
    const end = hhmmToMinutes(m.endTime as string);
    return appt.startMin < end && start < appt.endMin;
  });
  return dominantKind(hit);
}
