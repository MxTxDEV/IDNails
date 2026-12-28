import { shopNow } from "@/lib/shop-time";
import Link from "next/link";
import { CalendarDays, List, Plus, Repeat } from "lucide-react";
import { getAppointmentDayCounts, LIST_LIMIT, listAppointments, listAppointmentsInRange, type AppointmentRangeFilter } from "@/lib/data/appointments";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate, formatTime, formatWhatsappDisplay } from "@/lib/utils";
import { APPOINTMENT_STATUS_LABEL, APPOINTMENT_STATUS_VARIANT } from "@/lib/labels";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { AutoRefresh } from "@/components/auto-refresh";
import { AppointmentRowActions } from "./row-actions";
import { CalendarToolbar } from "./calendar/calendar-toolbar";
import { TimeGrid, type GridAppointment } from "./calendar/time-grid";
import { SwappableRow } from "./calendar/appointment-dnd";
import { ProfessionalDayGrid, type ProfessionalDayAppointment } from "./calendar/professional-day-grid";
import { MonthGrid, type MonthAppointment } from "./calendar/month-grid";
import { MobileDayAgenda, MobileWeekAgenda, type DayAgendaItem, type WeekDaySection } from "./calendar/mobile-day-agenda";
import { MobileMonthGrid, type MonthDayCount } from "./calendar/mobile-month-grid";
import {
  addDays,
  dateOnlyUTC,
  gridHourBounds,
  isSameDay,
  parseAnchor,
  periodLabel,
  rangeForView,
  startOfMonth,
  startOfWeek,
  toISODate,
  type CalendarView,
} from "./calendar/calendar-dates";
import type { AppointmentStatus } from "@prisma/client";
import { requireAdminContext } from "@/lib/require-admin";
import { appointmentClientName } from "@/lib/appointment-client";
import { describeSeries } from "@/lib/recurring-helpers";
import { MiniCalendar } from "./calendar/mini-calendar";
import { FiltersToggle } from "./filters-toggle";
import { DayMarkButton } from "./calendar/day-mark-dialog";
import { listDayMarksInRange, listUpcomingDayMarks, type DayMarkRow } from "@/lib/data/day-marks";
import { MARK_COLOR, markKindForAppointment, markReason, type MarkKind } from "@/lib/day-marks";
import type { BreakInfo } from "./calendar/break-types";
import { getOpenIntervals, type DayAvailability } from "@/lib/data/calendar-availability";
import { openSlotStarts, minutesToHHMM, intersectSegments, coversWholeDay, type ClosedSegment } from "@/lib/quick-slots";

/** Os botões "+" do calendário são de 15 em 15 minutos — o mesmo passo do motor de disponibilidade. */
const QUICK_SLOT_STEP = 15;

const RANGES: { value: AppointmentRangeFilter; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "tomorrow", label: "Amanhã" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Mês" },
  { value: "all", label: "Todos" },
];

const STATUSES: AppointmentStatus[] = ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"];
const CALENDAR_VIEWS: CalendarView[] = ["day", "week", "month"];

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    cal?: string;
    date?: string;
    mday?: string;
    range?: string;
    professionalId?: string;
    status?: string;
    q?: string;
    mini?: string;
  }>;
}) {
  const user = await requireAdminContext();
  const sp = await searchParams;
  const isCalendar = sp.view !== "list";
  const calendarView: CalendarView = CALENDAR_VIEWS.includes(sp.cal as CalendarView)
    ? (sp.cal as CalendarView)
    : "day";
  const anchor = parseAnchor(sp.date);
  const range = (sp.range as AppointmentRangeFilter) ?? "week";
  const isProfessionalLogin = user.role === "PROFESSIONAL";
  // Login de profissional só vê os próprios atendimentos — nunca aceita um
  // professionalId diferente vindo da URL, sempre o da própria sessão.
  const professionalId = isProfessionalLogin ? (user.professionalId ?? undefined) : sp.professionalId || undefined;
  const status = (sp.status as AppointmentStatus) || undefined;
  // Dia exibido na lista do celular (visão de Dia): o próprio `mday` ou a data em foco no calendário.
  const mobileDay = parseAnchor(sp.mday ?? sp.date);

  /** Preserva os filtros ativos ao trocar de visão/período. */
  function buildHref(next: {
    view?: CalendarView;
    date?: string;
    mode?: "list" | "calendar";
    range?: AppointmentRangeFilter;
  }) {
    const params = new URLSearchParams();
    const mode = next.mode ?? (isCalendar ? "calendar" : "list");
    if (mode === "calendar") {
      params.set("cal", next.view ?? calendarView);
      params.set("date", next.date ?? toISODate(anchor));
    } else {
      params.set("view", "list");
      const listRange = next.range ?? (sp.range as AppointmentRangeFilter | undefined);
      if (listRange) params.set("range", listRange);
    }
    if (professionalId) params.set("professionalId", professionalId);
    if (status) params.set("status", status);
    if (sp.q) params.set("q", sp.q);
    return `/admin/appointments?${params.toString()}`;
  }

  /** Navegação de dia no celular: leva a data em foco junto, para marcações e contagens serem as do dia exibido. */
  function buildMobileDayHref(day: Date) {
    const params = new URLSearchParams();
    params.set("cal", calendarView);
    params.set("date", toISODate(day));
    params.set("mday", toISODate(day));
    if (professionalId) params.set("professionalId", professionalId);
    if (status) params.set("status", status);
    if (sp.q) params.set("q", sp.q);
    return `/admin/appointments?${params.toString()}`;
  }

  /** Toca num dia da grade mensal (mobile) → vai direto pra visão de Dia daquela data. */
  function buildMonthDayHref(day: Date) {
    const params = new URLSearchParams();
    params.set("cal", "day");
    params.set("date", toISODate(day));
    params.set("mday", toISODate(day));
    if (professionalId) params.set("professionalId", professionalId);
    if (status) params.set("status", status);
    if (sp.q) params.set("q", sp.q);
    return `/admin/appointments?${params.toString()}`;
  }

  /** Atalho do calendário: abre "Novo agendamento" já com data/hora/profissional preenchidos. */
  function buildNewHref(args: { date: string; time?: string; professionalId?: string; outside?: boolean }) {
    const params = new URLSearchParams({ date: args.date });
    if (args.outside) params.set("outside", "1");
    if (args.time) params.set("time", args.time);
    const targetProfessional = args.professionalId ?? professionalId;
    if (targetProfessional) params.set("professionalId", targetProfessional);
    return `/admin/appointments/new?${params.toString()}`;
  }

  const { from, to } = rangeForView(calendarView, anchor);

  // Mini calendário lateral: mês exibido (padrão: o da data em foco) e os dias com agendamento.
  const miniMonth =
    sp.mini && /^\d{4}-\d{2}$/.test(sp.mini) ? startOfMonth(new Date(`${sp.mini}-01T00:00:00.000Z`)) : startOfMonth(anchor);
  const miniMonthKey = (d: Date) => toISODate(startOfMonth(d)).slice(0, 7);
  const miniGridStart = startOfWeek(miniMonth);
  /** Troca só o mês do mini calendário, preservando visão, data e filtros da agenda principal. */
  function buildMiniHref(target: Date) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) if (value) params.set(key, value);
    params.set("mini", miniMonthKey(target));
    return `/admin/appointments?${params.toString()}`;
  }

  const canMarkDays = user.role === "ADMIN";
  // Compromisso: privado só para quem criou; o profissional só enxerga o que é da equipe toda e os dele.
  const markViewer = { id: user.id, role: user.role, professionalId: user.professionalId ?? null };
  const [fetchedAppointments, professionals, mobileDayAppointments, miniCounts, rangeMarks, miniMarks, upcomingMarks] = await Promise.all([
    isCalendar
      ? listAppointmentsInRange(user.companyId, { from, to, professionalId, status, customerQuery: sp.q })
      : listAppointments(user.companyId, { range, professionalId, status, customerQuery: sp.q }),
    isProfessionalLogin ? Promise.resolve([]) : prisma.professional.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" } }),
    isCalendar && calendarView === "day"
      ? listAppointmentsInRange(user.companyId, { from: mobileDay, to: addDays(mobileDay, 1), professionalId, status, customerQuery: sp.q })
      : Promise.resolve([]),
    isCalendar
      ? getAppointmentDayCounts(user.companyId, { from: miniGridStart, to: addDays(miniGridStart, 42), professionalId })
      : Promise.resolve({}),
    // Feriado / folga / fora de expediente: do período exibido, do mini calendário e (pra tela de marcar) os próximos.
    isCalendar ? listDayMarksInRange(user.companyId, from, to, markViewer) : Promise.resolve([] as DayMarkRow[]),
    isCalendar ? listDayMarksInRange(user.companyId, miniGridStart, addDays(miniGridStart, 42), markViewer) : Promise.resolve([] as DayMarkRow[]),
    listUpcomingDayMarks(user.companyId, 60, markViewer),
  ]);
  // Lista: mostra no máximo LIST_LIMIT linhas (a busca trouxe uma a mais só para saber que existem outras).
  const listTruncated = !isCalendar && fetchedAppointments.length > LIST_LIMIT;
  const appointments = listTruncated ? fetchedAppointments.slice(0, LIST_LIMIT) : fetchedAppointments;
  const groupMarks = (rows: DayMarkRow[]) => {
    const byDay: Record<string, DayMarkRow[]> = {};
    for (const row of rows) (byDay[row.date] ??= []).push(row);
    return byDay;
  };
  // Na lista não há grade de datas: busca as marcas que cobrem os dias dos agendamentos mostrados.
  let rowMarks = rangeMarks;
  if (!isCalendar && appointments.length > 0) {
    const times = appointments.map((a) => a.appointmentDate.getTime());
    rowMarks = await listDayMarksInRange(user.companyId, new Date(Math.min(...times)), new Date(Math.max(...times) + 86_400_000), markViewer);
  }
  const rowMarksByDay = groupMarks(rowMarks);
  /** Feriado/folga/fora de expediente que atinge ESTE agendamento (pinta só a linha/bloco dele). */
  const markKindOf = (appt: (typeof appointments)[number]): MarkKind | null =>
    markKindForAppointment(rowMarksByDay[toISODate(appt.appointmentDate)], {
      professionalId: appt.professionalId,
      startMin: appt.startTime.getUTCHours() * 60 + appt.startTime.getUTCMinutes(),
      endMin: appt.endTime.getUTCHours() * 60 + appt.endTime.getUTCMinutes(),
    });
  const rangeMarksByDay = groupMarks(rangeMarks);
  const miniMarksByDay = groupMarks(miniMarks);

  const today = dateOnlyUTC(shopNow());
  const dayCount = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  const days = Array.from({ length: dayCount }, (_, i) => addDays(from, i));

  // Horários livres pros botões de agendamento rápido (Dia e Semana). Uma
  // consulta por fonte pro período todo — ver getOpenIntervals.
  const quickProfessionalIds = isProfessionalLogin
    ? user.professionalId
      ? [user.professionalId]
      : []
    : professionalId
      ? [professionalId]
      : professionals.map((b) => b.id);
  const openIntervals =
    isCalendar && quickProfessionalIds.length > 0
      ? await getOpenIntervals(user.companyId, quickProfessionalIds, from, to)
      : new Map<string, DayAvailability>();
  const nowUtc = shopNow();
  /** Minuto a partir do qual um dia ainda aceita agendamento: nada em dias passados, só o futuro hoje. */
  const notBeforeMinute = (day: Date) =>
    day.getTime() < today.getTime() ? Infinity : isSameDay(day, today) ? nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes() : 0;

  /** Trechos fechados de um dia que valem pra TODOS os profissionais considerados (se um atende, o horário não é trancado). */
  const closedForAllProfessionals = (availability: Map<string, DayAvailability>, day: Date): ClosedSegment[] => {
    const perProfessional = quickProfessionalIds.map((id) => availability.get(`${id}|${toISODate(day)}`)?.closed ?? []);
    if (perProfessional.length === 0) return [];
    return perProfessional.reduce((acc, segs) => intersectSegments(acc, segs));
  };

  const dayOpenSlots: Record<string, number[]> = {};
  const dayClosedSegments: Record<string, ClosedSegment[]> = {};
  const weekOpenSlots: Record<string, { minute: number; professionalId?: string }[]> = {};
  const weekClosedSegments: Record<string, ClosedSegment[]> = {};
  const closedDayKeys = new Set<string>();

  // Intervalo (almoço) arrastável: Dia = um por profissional/coluna; Semana e Mês só quando há UM profissional no contexto
  // (com vários numa mesma coluna não dá pra saber de quem é o intervalo que se está movendo).
  const professionalNameById = new Map<string, string>(professionals.map((b) => [b.id, b.name]));
  if (isProfessionalLogin && user.professionalId) professionalNameById.set(user.professionalId, user.name);
  const breakInfoFor = (id: string, day: Date): BreakInfo | undefined => {
    if (day.getTime() < today.getTime()) return undefined;
    const a = openIntervals.get(`${id}|${toISODate(day)}`);
    if (!a?.working || !a.breakWindow) return undefined;
    return {
      professionalId: id,
      professionalName: professionalNameById.get(id) ?? "Profissional",
      date: toISODate(day),
      start: a.breakWindow.start,
      end: a.breakWindow.end,
      workStart: a.working.start,
      workEnd: a.working.end,
      busy: a.busy,
      isOverride: a.breakIsOverride,
    };
  };
  const singleProfessionalId = quickProfessionalIds.length === 1 ? quickProfessionalIds[0] : null;
  const dayBreakInfo: Record<string, BreakInfo | undefined> = {};
  const rangeBreakInfo: Record<string, BreakInfo | undefined> = {};
  if (calendarView === "day") {
    for (const id of quickProfessionalIds) dayBreakInfo[id] = breakInfoFor(id, from);
  } else if (singleProfessionalId) {
    for (const day of days) rangeBreakInfo[toISODate(day)] = breakInfoFor(singleProfessionalId, day);
  }
  if (calendarView === "day") {
    for (const id of quickProfessionalIds) {
      const info = openIntervals.get(`${id}|${toISODate(from)}`);
      dayOpenSlots[id] = openSlotStarts(info?.open ?? [], QUICK_SLOT_STEP, notBeforeMinute(from));
      dayClosedSegments[id] = info?.closed ?? [];
    }
  } else if (calendarView === "week") {
    for (const day of days) {
      const firstProfessionalByMinute = new Map<number, string>();
      for (const id of quickProfessionalIds) {
        const open = openIntervals.get(`${id}|${toISODate(day)}`)?.open ?? [];
        for (const minute of openSlotStarts(open, QUICK_SLOT_STEP, notBeforeMinute(day))) {
          if (!firstProfessionalByMinute.has(minute)) firstProfessionalByMinute.set(minute, id);
        }
      }
      weekOpenSlots[toISODate(day)] = [...firstProfessionalByMinute.entries()]
        .sort((a, b) => a[0] - b[0])
        // Com um profissional só no filtro o form já o recebe pelo próprio filtro; sem filtro, pré-seleciona o 1º livre.
        .map(([minute, id]) => ({ minute, professionalId: id }));
      weekClosedSegments[toISODate(day)] = closedForAllProfessionals(openIntervals, day);
    }
  }
  for (const day of days) {
    if (coversWholeDay(closedForAllProfessionals(openIntervals, day))) closedDayKeys.add(toISODate(day));
  }

  // Celular, visão de Dia: disponibilidade do dia exibido (pode ser outro dia que o do desktop).
  const mobileAvailability =
    isCalendar && calendarView === "day" && quickProfessionalIds.length > 0
      ? await getOpenIntervals(user.companyId, quickProfessionalIds, mobileDay, addDays(mobileDay, 1))
      : new Map<string, DayAvailability>();
  const mobileDayClosed = calendarView === "day" && coversWholeDay(closedForAllProfessionals(mobileAvailability, mobileDay));
  // Chips com os horários livres, só quando o contexto é de UM profissional.
  const mobileFreeSlots =
    calendarView === "day" && quickProfessionalIds.length === 1 && mobileDay.getTime() >= today.getTime()
      ? openSlotStarts(
          mobileAvailability.get(`${quickProfessionalIds[0]}|${toISODate(mobileDay)}`)?.open ?? [],
          QUICK_SLOT_STEP,
          notBeforeMinute(mobileDay)
        ).map((m) => ({
          label: minutesToHHMM(m),
          time: minutesToHHMM(m),
          professionalId: quickProfessionalIds[0],
          href: buildNewHref({ date: toISODate(mobileDay), time: minutesToHHMM(m), professionalId: quickProfessionalIds[0] }),
        }))
      : [];

  // Visão de Dia: uma coluna fixa por profissional lado a lado (Regra: nunca
  // misturar agendamentos de profissionais diferentes na mesma coluna/lane).
  // Login de profissional só tem a própria coluna; filtro de profissional específico
  // reduz pra uma coluna só; sem filtro, mostra todos os profissionais.
  const dayViewProfessionals = isProfessionalLogin
    ? user.professionalId
      ? [{ id: user.professionalId, name: user.name }]
      : []
    : professionalId
      ? professionals.filter((b) => b.id === professionalId)
      : professionals;

  const toBlock = (appt: (typeof appointments)[number]) => ({
    id: appt.id,
    customerId: appt.customerId,
    customerName: appointmentClientName(appt),
    notes: appt.notes,
    recurring: appt.recurringOccurrence
      ? {
          seriesId: appt.recurringOccurrence.recurringAppointmentId,
          label: describeSeries(appt.recurringOccurrence.recurringAppointment),
        }
      : null,
    professionalName: appt.professional.name,
    services: appt.services.map((s) => s.serviceName).join(", "),
    status: appt.status,
    statusLabel: APPOINTMENT_STATUS_LABEL[appt.status],
    timeLabel: `${formatTime(appt.startTime)}–${formatTime(appt.endTime)}`,
    durationMin: Math.round((appt.endTime.getTime() - appt.startTime.getTime()) / 60_000),
    clientConfirmedAt: appt.clientConfirmedAt?.toISOString() ?? null,
    markKind: markKindOf(appt),
    price: formatCurrency(appt.totalPrice.toString()),
    priceValue: Number(appt.totalPrice),
    paidValue: appt.payments.length > 0 ? appt.payments.reduce((sum, pay) => sum + Number(pay.amount), 0) : null,
  });

  const renderActions = (appt: (typeof appointments)[number]) => (
    <AppointmentRowActions key={appt.id} id={appt.id} status={appt.status} hasPayment={appt.payments.length > 0} paymentMethods={appt.payments.map((p) => p.paymentMethod)} recurring={!!appt.recurringOccurrence} />
  );

  // Visão de Semana no celular: um carrossel por dia, empilhados.
  const daySections: WeekDaySection[] = days.map((day) => ({
    day,
    dayLabel: periodLabel("day", day),
    isToday: isSameDay(day, today),
    newHref: day.getTime() >= today.getTime() ? buildNewHref({ date: toISODate(day), outside: closedDayKeys.has(toISODate(day)) }) : undefined,
    closed: closedDayKeys.has(toISODate(day)),
    items: appointments
      .filter((appt) => isSameDay(appt.appointmentDate, day))
      .map<DayAgendaItem>((appt) => ({
        block: toBlock(appt),
        actions: renderActions(appt),
        startTime: appt.startTime,
        endTime: appt.endTime,
      })),
  }));

  // Visão de Mês no celular: só a contagem por dia (grade compacta,
  // tocar num dia leva pra visão de Dia) — não precisa dos cards inteiros.
  const monthCounts: MonthDayCount[] = days.map((day) => {
    const dayAppointments = appointments.filter((appt) => isSameDay(appt.appointmentDate, day));
    return {
      day,
      count: dayAppointments.length,
      hasPending: dayAppointments.some((appt) => appt.status === "PENDING"),
    };
  });

  return (
    <div className="space-y-3 md:space-y-6">
      <AutoRefresh />

      <div className="flex flex-wrap items-center justify-between gap-2 md:gap-3">
        <div className="max-md:contents">
          <h1 className="text-2xl font-semibold text-foreground max-md:sr-only">Agendamentos</h1>
          <p className="text-sm max-md:hidden text-foreground-muted">
            {listTruncated ? `Mostrando os primeiros ${LIST_LIMIT} agendamentos — escolha um período menor ou filtre para ver os demais` : `${appointments.length} agendamento(s) no período`}
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-2 md:flex-wrap">
          <div className="inline-flex items-center gap-1 rounded-full border p-1">
            <Link
              href={buildHref({ mode: "calendar" })}
              className={
                "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all md:px-3 md:py-1 " +
                (isCalendar ? "seg-active" : "text-foreground-muted hover:text-foreground")
              }
            >
              <CalendarDays className="h-4 w-4 md:h-3.5 md:w-3.5" /> <span className="max-md:sr-only">Calendário</span>
            </Link>
            <Link
              href={buildHref({ mode: "list" })}
              className={
                "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all md:px-3 md:py-1 " +
                (!isCalendar ? "seg-active" : "text-foreground-muted hover:text-foreground")
              }
            >
              <List className="h-4 w-4 md:h-3.5 md:w-3.5" /> <span className="max-md:sr-only">Lista</span>
            </Link>
          </div>
          <DayMarkButton
            defaultDate={toISODate(isCalendar && calendarView === "day" ? mobileDay : anchor)}
            professionals={professionals.map((b) => ({ id: b.id, name: b.name }))}
            upcoming={upcomingMarks}
            isAdmin={canMarkDays}
            ownProfessionalId={user.professionalId ?? null}
          />
          <Link href="/admin/appointments/new" className="hidden md:block">
            <Button>
              <Plus className="h-4 w-4" /> Novo agendamento
            </Button>
          </Link>
        </div>
        {/* Filtros — compartilhados pelas duas visões; recolhidos no celular */}
        <FiltersToggle active={[!isProfessionalLogin && sp.professionalId, status, sp.q].filter(Boolean).length}>
      <form className="grid gap-2 md:flex md:flex-wrap md:gap-3">
        {isCalendar ? (
          <>
            <input type="hidden" name="cal" value={calendarView} />
            <input type="hidden" name="date" value={toISODate(anchor)} />
          </>
        ) : (
          <>
            <input type="hidden" name="view" value="list" />
            <input type="hidden" name="range" value={range} />
          </>
        )}
        {!isProfessionalLogin && (
          <Select name="professionalId" defaultValue={professionalId} className="md:w-48" aria-label="Filtrar por profissional">
            <option value="">Todos os profissionais</option>
            {professionals.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        )}
        <Select name="status" defaultValue={status} className="md:w-48" aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {APPOINTMENT_STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        <Input name="q" placeholder="Buscar cliente..." defaultValue={sp.q} className="md:w-56" />
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>
        </FiltersToggle>
      </div>

      {isCalendar ? (
        <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:items-start xl:gap-6">
        <div className="min-w-0 space-y-4">
          <CalendarToolbar view={calendarView} anchor={anchor} buildHref={buildHref} />
          {calendarView === "day" && (rangeMarksByDay[toISODate(from)]?.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="Marcações do dia">
              {rangeMarksByDay[toISODate(from)].map((m) => (
                <span
                  key={m.id}
                  className={`rounded-xl border px-3 py-1.5 text-sm font-medium ${MARK_COLOR[m.kind as MarkKind]?.chip ?? ""}`}
                >
                  {markReason(m)}
                  {m.isPrivate ? " · só você" : ""}{m.professionalName ? ` · só ${m.professionalName}` : m.kind === "REMINDER" ? "" : " · toda a manicure"}
                </span>
              ))}
            </div>
          )}
          <p className="hidden text-xs text-foreground-muted md:block">
            Dica: arraste um agendamento <strong className="font-medium text-foreground">sobre outro</strong> para trocar os horários dos dois, ou{" "}
            <strong className="font-medium text-foreground">para um espaço livre</strong> da agenda para mudar o horário. No iPad/tablet,
            toque na <strong className="font-medium text-foreground">mãozinha</strong> do agendamento e arraste.
          </p>

          {calendarView === "day" ? (
            <MobileDayAgenda
              date={toISODate(mobileDay)}
              dayLabel={periodLabel("day", mobileDay)}
              isToday={isSameDay(mobileDay, today)}
              week={Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(mobileDay), i)).map((day) => ({
                iso: toISODate(day),
                href: buildMobileDayHref(day),
                number: day.getUTCDate(),
                selected: isSameDay(day, mobileDay),
                today: isSameDay(day, today),
                hasAppointments: ((miniCounts as Record<string, { count: number }>)[toISODate(day)]?.count ?? 0) > 0,
              }))}
              prevHref={buildMobileDayHref(addDays(mobileDay, -7))}
              nextHref={buildMobileDayHref(addDays(mobileDay, 7))}
              todayHref={buildMobileDayHref(today)}
              newHref={mobileDay.getTime() >= today.getTime() ? buildNewHref({ date: toISODate(mobileDay), outside: mobileDayClosed }) : undefined}
              freeSlots={mobileFreeSlots}
              closed={mobileDayClosed}
              items={mobileDayAppointments.map<DayAgendaItem>((appt) => ({
                block: toBlock(appt),
                actions: renderActions(appt),
                startTime: appt.startTime,
                endTime: appt.endTime,
              }))}
            />
          ) : calendarView === "month" ? (
            <MobileMonthGrid
              days={days}
              month={startOfMonth(anchor).getUTCMonth()}
              today={today}
              counts={monthCounts}
              closedDays={closedDayKeys}
              buildHref={buildMonthDayHref}
            />
          ) : (
            <MobileWeekAgenda days={daySections} />
          )}

          <Card className="hidden p-4 md:block">
            {calendarView === "month" ? (
              <MonthGrid
                days={days}
                month={startOfMonth(anchor).getUTCMonth()}
                today={today}
                buildNewHref={(day) => buildNewHref({ date: toISODate(day), outside: closedDayKeys.has(toISODate(day)) })}
                closedDays={closedDayKeys}
                breakInfo={rangeBreakInfo}
                marks={rangeMarksByDay}
                appointments={appointments.map<MonthAppointment>((appt) => ({
                  block: toBlock(appt),
                  actions: renderActions(appt),
                  day: appt.appointmentDate,
                }))}
              />
            ) : calendarView === "day" ? (
              (() => {
                const { startHour, endHour } = gridHourBounds(appointments);
                return (
                  <ProfessionalDayGrid
                    date={toISODate(from)}
                    professionals={dayViewProfessionals}
                    startHour={startHour}
                    endHour={endHour}
                    openSlots={dayOpenSlots}
                    closedSegments={dayClosedSegments}
                    breakInfo={dayBreakInfo}
                    buildNewHref={({ time, professionalId: slotProfessionalId, outside }) =>
                      buildNewHref({ date: toISODate(from), time, professionalId: slotProfessionalId, outside })
                    }
                    emptyProfessionalLabel={
                      isProfessionalLogin ? "Nenhum profissional vinculado a este login." : "Cadastre um profissional pra ver a agenda por aqui."
                    }
                    appointments={appointments.map<ProfessionalDayAppointment>((appt) => ({
                      block: toBlock(appt),
                      actions: renderActions(appt),
                      startTime: appt.startTime,
                      endTime: appt.endTime,
                      day: appt.appointmentDate,
                      professionalId: appt.professionalId,
                    }))}
                  />
                );
              })()
            ) : (
              (() => {
                const { startHour, endHour } = gridHourBounds(appointments);
                return (
                  <TimeGrid
                    days={days}
                    startHour={startHour}
                    endHour={endHour}
                    today={today}
                    openSlots={weekOpenSlots}
                    closedSegments={weekClosedSegments}
                    breakInfo={rangeBreakInfo}
                    dayMarks={rangeMarksByDay}
                    breakMoveHint={singleProfessionalId ? undefined : "filtre um profissional para mover o intervalo"}
                    buildNewHref={buildNewHref}
                    appointments={appointments.map<GridAppointment>((appt) => ({
                      block: toBlock(appt),
                      actions: renderActions(appt),
                      startTime: appt.startTime,
                      endTime: appt.endTime,
                      day: appt.appointmentDate,
                    }))}
                  />
                );
              })()
            )}
          </Card>
        </div>
        <aside className="hidden xl:sticky xl:top-4 xl:block">
          <MiniCalendar
            month={miniMonth}
            selected={anchor}
            today={today}
            counts={miniCounts}
            marks={miniMarksByDay}
            prevHref={buildMiniHref(addDays(miniMonth, -1))}
            nextHref={buildMiniHref(addDays(miniMonth, 32))}
            todayHref={buildHref({ date: toISODate(today) })}
            buildDayHref={(day) => buildHref({ date: toISODate(day) })}
          />
        </aside>
        </div>
      ) : (
        <>
          <p className="hidden text-xs text-foreground-muted md:block">
            Dica: arraste um agendamento <strong className="font-medium text-foreground">sobre outro</strong> para trocar os horários dos dois. Para mudar
            para um horário livre, use a visão de calendário.
          </p>
          <div className="scroll-row flex gap-2 md:flex-wrap">
            {RANGES.map((r) => (
              <Link key={r.value} href={buildHref({ mode: "list", range: r.value })}>
                <Button size="sm" variant={range === r.value ? "default" : "secondary"}>
                  {r.label}
                </Button>
              </Link>
            ))}
          </div>

          <Card variant="solid">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Profissional</TableHead>
                  <TableHead>Serviços</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {appointments.map((appt) => (
                  <SwappableRow
                    key={appt.id}
                    status={appt.status}
                    tint={markKindOf(appt) ? MARK_COLOR[markKindOf(appt)!].row : undefined}
                    source={{
                      id: appt.id,
                      customerName: appointmentClientName(appt),
                      timeLabel: `${formatDate(appt.appointmentDate)} ${formatTime(appt.startTime)}–${formatTime(appt.endTime)}`,
                      professionalName: appt.professional.name,
                      durationMin: Math.round((appt.endTime.getTime() - appt.startTime.getTime()) / 60_000),
                    }}
                  >
                    <TableCell className="text-foreground">
                      {formatDate(appt.appointmentDate)}
                      <br />
                      <span className="text-xs text-foreground-muted">{formatTime(appt.startTime)}</span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {appt.customerId ? (
                          <Link href={`/admin/customers/${appt.customerId}`} draggable={false} className="font-medium text-foreground hover:underline">
                            {appointmentClientName(appt)}
                          </Link>
                        ) : (
                          <span className="font-medium text-foreground">{appointmentClientName(appt)}</span>
                        )}
                        {appt.recurringOccurrence && (
                          <Link
                            href={`/admin/recurring-appointments/${appt.recurringOccurrence.recurringAppointmentId}`}
                            draggable={false}
                            title="Faz parte de uma recorrência"
                            className="text-secondary-light"
                          >
                            <Repeat className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                      <p className="text-xs text-foreground-muted">
                        {appt.customer ? formatWhatsappDisplay(appt.customer.whatsapp) : "Cliente avulso"}
                        {appt.notes ? ` · ${appt.notes}` : ""}
                      </p>
                    </TableCell>
                    <TableCell className="text-foreground-muted">{appt.professional.name}</TableCell>
                    <TableCell className="text-foreground-muted">
                      {appt.services.map((s) => s.serviceName).join(", ")}
                    </TableCell>
                    <TableCell className="text-foreground-muted">{formatCurrency(appt.totalPrice.toString())}</TableCell>
                    <TableCell>
                      <Badge variant={APPOINTMENT_STATUS_VARIANT[appt.status]}>{APPOINTMENT_STATUS_LABEL[appt.status]}</Badge>
                      {(appt.status === "PENDING" || appt.status === "CONFIRMED") && (
                        <p className={`mt-1 text-xs ${appt.clientConfirmedAt ? "text-success" : "text-foreground-muted"}`}>
                          {appt.clientConfirmedAt ? "✅ Cliente confirmou" : "Aguardando o cliente confirmar"}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <AppointmentRowActions id={appt.id} status={appt.status} hasPayment={appt.payments.length > 0} paymentMethods={appt.payments.map((p) => p.paymentMethod)} recurring={!!appt.recurringOccurrence} />
                    </TableCell>
                  </SwappableRow>
                ))}
                {appointments.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <EmptyState
                        icon={CalendarDays}
                        title="Nenhum agendamento neste período"
                        description="Experimente trocar o filtro de período ou crie um novo agendamento."
                        action={
                          <Link href="/admin/appointments/new">
                            <Button size="sm">
                              <Plus className="h-4 w-4" /> Novo agendamento
                            </Button>
                          </Link>
                        }
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}
