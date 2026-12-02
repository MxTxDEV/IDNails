import { AppointmentBlock } from "./appointment-block";
import { assignLanes, type GridAppointment } from "./time-grid";
import { minutesFromMidnight } from "./calendar-dates";
import { QuickAddSlot } from "./quick-add-slot";
import { ClosedOverlay } from "./closed-overlay";
import { DraggableBreak } from "./draggable-break";
import { AppointmentDropZone } from "./appointment-dnd";
import type { BreakInfo } from "./break-types";
import { minutesToHHMM, type ClosedSegment } from "@/lib/quick-slots";
import { sumDayRevenue } from "@/lib/day-revenue";
import { formatCurrency } from "@/lib/utils";

const HOUR_HEIGHT = 80; // px por hora — mesma escala do TimeGrid, pra ficar consistente entre as visões
const MIN_COLUMN_WIDTH = 200; // px — abaixo disso os blocos ficam ilegíveis com 2 linhas

export type ProfessionalDayAppointment = GridAppointment & { professionalId: string };

/**
 * Visão de Dia com uma coluna fixa por profissional, lado a lado na mesma tela
 * — ao contrário do TimeGrid (colunas = dias), aqui colunas = profissionais,
 * todos mostrando o MESMO dia. Cada profissional fica sempre na mesma coluna
 * (não reagrupa por sobreposição de horário como o TimeGrid faz entre
 * dias), justamente pra comparar as agendas visualmente de forma estável.
 */
export function ProfessionalDayGrid({
  date,
  professionals,
  appointments,
  startHour,
  endHour,
  emptyProfessionalLabel = "Sem profissionais cadastrados.",
  openSlots,
  closedSegments,
  breakInfo,
  buildNewHref,
}: {
  /** Dia exibido (YYYY-MM-DD) — destino quando um agendamento é solto numa coluna. */
  date: string;
  professionals: { id: string; name: string }[];
  appointments: ProfessionalDayAppointment[];
  startHour: number;
  endHour: number;
  emptyProfessionalLabel?: string;
  /** Início (minutos do dia) de cada célula de 15min livre, por profissional. */
  openSlots?: Record<string, number[]>;
  /** Trechos fechados (fora do expediente, intervalo, folga, bloqueio), por profissional. */
  closedSegments?: Record<string, ClosedSegment[]>;
  /** Intervalo arrastável de cada profissional neste dia (ausente = não dá pra mover). */
  breakInfo?: Record<string, BreakInfo | undefined>;
  buildNewHref?: (args: { time: string; professionalId: string; outside?: boolean }) => string;
}) {
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const gridHeight = hours.length * HOUR_HEIGHT;

  if (professionals.length === 0) {
    return <p className="p-6 text-center text-sm text-foreground-muted">{emptyProfessionalLabel}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: professionals.length * MIN_COLUMN_WIDTH + 56 }}>
        {/* Cabeçalho com o nome de cada profissional */}
        <div className="flex border-b">
          <div className="w-14 shrink-0" />
          {professionals.map((professional) => (
            <div key={professional.id} className="flex-1 px-2 pb-2 text-center">
              <p className="truncate text-sm font-semibold text-foreground">{professional.name}</p>
            </div>
          ))}
        </div>

        {/* Corpo com as horas */}
        <div className="flex" style={{ height: gridHeight }}>
          <div className="w-14 shrink-0">
            {hours.map((h) => (
              <div key={h} className="relative" style={{ height: HOUR_HEIGHT }}>
                <span className="absolute -top-2 right-2 text-[11px] tabular-nums text-foreground-muted">
                  {String(h).padStart(2, "0")}:00
                </span>
              </div>
            ))}
          </div>

          {professionals.map((professional) => {
            const professionalAppointments = assignLanes(appointments.filter((a) => a.professionalId === professional.id));
            return (
              <AppointmentDropZone
                key={professional.id}
                date={date}
                professionalId={professional.id}
                professionalName={professional.name}
                startHour={startHour}
                hourHeight={HOUR_HEIGHT}
                className="relative flex-1 border-l"
              >
                {hours.map((h) => (
                  <div key={h} className="relative border-b border-[var(--border-glass)]" style={{ height: HOUR_HEIGHT }}>
                    {[25, 50, 75].map((pct) => (
                      <span key={pct} className="absolute inset-x-0 border-t border-dashed border-foreground/[0.04]" style={{ top: `${pct}%` }} />
                    ))}
                  </div>
                ))}

                {(closedSegments?.[professional.id] ?? [])
                  .filter((segment) => !(breakInfo?.[professional.id] && segment.reason === "Intervalo"))
                  .map((segment) => (
                    <ClosedOverlay
                      key={`${segment.start}-${segment.reason}`}
                      segment={segment}
                      startHour={startHour}
                      endHour={endHour}
                      hourHeight={HOUR_HEIGHT}
                      hrefTemplate={buildNewHref?.({ time: "TIME_PLACEHOLDER", professionalId: professional.id, outside: true })}
                    />
                  ))}
                {breakInfo?.[professional.id] && (
                  <DraggableBreak info={breakInfo[professional.id]!} startHour={startHour} endHour={endHour} hourHeight={HOUR_HEIGHT} />
                )}

                {buildNewHref &&
                  (openSlots?.[professional.id] ?? [])
                    .filter((m) => m >= startHour * 60 && m < endHour * 60)
                    .map((m) => (
                      <QuickAddSlot
                        key={m}
                        href={buildNewHref({ time: minutesToHHMM(m), professionalId: professional.id })}
                        label={`Agendar ${minutesToHHMM(m)} com ${professional.name}`}
                        style={{ top: ((m - startHour * 60) / 60) * HOUR_HEIGHT + 1, height: HOUR_HEIGHT / 4 - 2 }}
                      />
                    ))}

                {professionalAppointments.map((appt) => {
                  const top = ((minutesFromMidnight(appt.startTime) - startHour * 60) / 60) * HOUR_HEIGHT;
                  const rawHeight =
                    ((minutesFromMidnight(appt.endTime) - minutesFromMidnight(appt.startTime)) / 60) * HOUR_HEIGHT;
                  const height = Math.max(22, rawHeight - 2);
                  const laneWidth = 100 / appt.lanes;
                  return (
                    <AppointmentBlock
                      key={appt.block.id}
                      data={appt.block}
                      actions={appt.actions}
                      dense={height < 38 || appt.lanes > 2}
                      resize={{ hourHeight: HOUR_HEIGHT, startMinute: minutesFromMidnight(appt.startTime), maxEndMinute: endHour * 60 }}
                      style={{
                        top: Math.max(0, top),
                        height,
                        left: `calc(${appt.lane * laneWidth}% + 3px)`,
                        width: `calc(${laneWidth}% - 6px)`,
                      }}
                    />
                  );
                })}
              </AppointmentDropZone>
            );
          })}
        </div>

        {/* Faturamento do dia, embaixo da coluna de cada profissional */}
        <div className="flex border-t-2" aria-label="Faturamento do dia">
          <div className="w-14 shrink-0" />
          {professionals.map((professional) => {
            const revenue = sumDayRevenue(
              appointments.filter((a) => a.professionalId === professional.id).map((a) => ({ status: a.block.status, paid: a.block.paidValue }))
            );
            return (
              <div key={professional.id} className="flex-1 border-l px-2 py-3 text-center">
                <p className="text-[11px] uppercase tracking-wide text-foreground-muted">Faturamento do dia</p>
                <p className="text-lg font-semibold tabular-nums text-success">{formatCurrency(revenue.received)}</p>
                <p className="text-[11px] text-foreground-muted">
                  {revenue.count} {revenue.count === 1 ? "atendimento pago" : "atendimentos pagos"}
                </p>
              </div>
            );
          })}
        </div>
        {professionals.length > 1 && (
          <p className="border-t px-2 py-2 text-right text-sm text-foreground-muted">
            {(() => {
              const all = sumDayRevenue(appointments.map((a) => ({ status: a.block.status, paid: a.block.paidValue })));
              return (
                <>
                  Total do dia: <span className="font-semibold tabular-nums text-success">{formatCurrency(all.received)}</span>
                </>
              );
            })()}
          </p>
        )}
      </div>
    </div>
  );
}
