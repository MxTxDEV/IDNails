import { shopTodayIso } from "@/lib/shop-time";

/**
 * Período de UM dia escolhido no calendário, guardado na URL como
 * `?period=day:2026-12-01`. Reaproveita o parâmetro `period` que dashboard,
 * financeiro e relatórios já usam, sem mudar a assinatura de nenhuma consulta.
 */
export type DayPeriod = `day:${string}`;

const DAY_RE = /^day:(\d{4})-(\d{2})-(\d{2})$/;

/** Data ISO (AAAA-MM-DD) de um período "day:…" válido e não futuro; senão null. */
export function parseDayPeriod(value: string | null | undefined, todayIso: string = shopTodayIso()): string | null {
  const m = value ? DAY_RE.exec(value) : null;
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  // Rejeita 2026-02-31 e afins (o Date "rola" pro mês seguinte).
  if (date.getUTCFullYear() !== Number(y) || date.getUTCMonth() !== Number(mo) - 1 || date.getUTCDate() !== Number(d)) return null;
  const iso = `${y}-${mo}-${d}`;
  if (iso > todayIso) return null;
  // Antes de 2000 só pode ser erro de digitação (ex.: ano com 2 dígitos virando 0026).
  if (Number(y) < 2000) return null;
  return iso;
}

export function isDayPeriod(value: string): value is DayPeriod {
  return value.startsWith("day:");
}

export function toDayPeriod(iso: string): DayPeriod {
  return `day:${iso}`;
}

/** Intervalo [from, to) do dia e do dia anterior (para comparar), em "hora de parede em UTC". */
export function dayRange(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, d));
  const to = new Date(Date.UTC(y, m - 1, d + 1));
  const prevFrom = new Date(Date.UTC(y, m - 1, d - 1));
  return { from, to, prevFrom, prevTo: from };
}

/** "01/12/2026" */
export function formatDayIso(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Valida o `?period=` vindo da URL: devolve um dos atalhos permitidos, um dia
 * válido ("day:…") ou o padrão. Evita que um valor qualquer da URL vire "tudo".
 */
export function normalizePeriodParam<T extends string>(raw: string | null | undefined, allowed: readonly T[], fallback: T): T | DayPeriod {
  const iso = parseDayPeriod(raw);
  if (iso) return toDayPeriod(iso);
  return (allowed as readonly string[]).includes(raw ?? "") ? (raw as T) : fallback;
}

/** Rótulo curto do período para títulos/CSV. */
export function dayPeriodLabel(period: string): string | null {
  return isDayPeriod(period) ? `Dia ${formatDayIso(period.slice(4))}` : null;
}
