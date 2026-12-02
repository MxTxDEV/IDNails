"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { getAvailableSlotsForAdminAction } from "@/actions/availability";
import { shopNow } from "@/lib/shop-time";

type Service = { id: string; name: string; price: number; durationMinutes: number };
type Professional = { id: string; name: string; services: Service[] };
type Slot = { iso: string; label: string };

/** Um horário a mais na mesma marcação (ex: o filho logo depois do pai). Quem manda no estado é o formulário. */
export type ExtraBooking = {
  key: string;
  professionalId: string;
  serviceIds: string[];
  date: string;
  slot: Slot | null;
  notes: string;
};

export type BusyRange = { professionalId: string; start: number; end: number };

export function ExtraEntry({
  index,
  value,
  professionals,
  busy,
  allowOutsideHours,
  onChange,
  onRemove,
}: {
  index: number;
  value: ExtraBooking;
  professionals: Professional[];
  /** Horários já escolhidos nos outros blocos — não dá pra marcar por cima deles. */
  busy: BusyRange[];
  /** Mesma opção do formulário: oferece horários fora do expediente. */
  allowOutsideHours: boolean;
  onChange: (next: ExtraBooking) => void;
  onRemove: () => void;
}) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);

  const professional = professionals.find((b) => b.id === value.professionalId) ?? null;
  const services = useMemo(() => professional?.services.filter((s) => value.serviceIds.includes(s.id)) ?? [], [professional, value.serviceIds]);
  const duration = services.reduce((sum, s) => sum + s.durationMinutes, 0);
  const price = services.reduce((sum, s) => sum + s.price, 0);

  async function load(professionalId: string, date: string, minutes: number) {
    if (!professionalId || minutes === 0) {
      setSlots([]);
      return;
    }
    setLoading(true);
    try {
      setSlots(await getAvailableSlotsForAdminAction(professionalId, date, minutes, allowOutsideHours));
    } finally {
      setLoading(false);
    }
  }

  const slotIsBusy = (slot: Slot) => {
    const start = Date.parse(slot.iso);
    const end = start + duration * 60_000;
    return busy.some((r) => r.professionalId === value.professionalId && start < r.end && r.start < end);
  };

  // A opção "fora do expediente" mudou: recarrega os horários do bloco (a escolha anterior já foi limpa pelo formulário).
  useEffect(() => {
    if (!value.professionalId || duration === 0) return;
    let cancelled = false;
    getAvailableSlotsForAdminAction(value.professionalId, value.date, duration, allowOutsideHours).then((result) => {
      if (!cancelled) setSlots(result);
    });
    return () => {
      cancelled = true;
    };
    // Só reage à troca da opção; o resto recarrega pelos próprios cliques do bloco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowOutsideHours]);

  const htmlId = `extra-${value.key}`;

  return (
    <div className="space-y-4 rounded-xl border border-secondary/40 bg-[var(--surface-subtle)] p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-foreground">Horário extra {index + 1}</p>
        <button type="button" onClick={onRemove} className="flex items-center gap-1 text-xs text-danger hover:underline" aria-label={`Remover horário extra ${index + 1}`}>
          <X className="h-3.5 w-3.5" /> Remover
        </button>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${htmlId}-professional`}>Profissional</Label>
        <Select
          id={`${htmlId}-professional`}
          value={value.professionalId}
          onChange={(e) => {
            onChange({ ...value, professionalId: e.target.value, serviceIds: [], slot: null });
            setSlots([]);
          }}
        >
          <option value="">Selecione um profissional</option>
          {professionals.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </div>

      {professional && (
        <div className="space-y-2">
          <Label>Serviços</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            {professional.services.map((s) => {
              const checked = value.serviceIds.includes(s.id);
              return (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => {
                    const next = checked ? value.serviceIds.filter((id) => id !== s.id) : [...value.serviceIds, s.id];
                    onChange({ ...value, serviceIds: next, slot: null });
                    const minutes = professional.services.filter((svc) => next.includes(svc.id)).reduce((sum, svc) => sum + svc.durationMinutes, 0);
                    void load(value.professionalId, value.date, minutes);
                  }}
                  className={`flex items-center justify-between rounded-xl border p-3 text-left text-sm transition-colors ${
                    checked ? "border-secondary bg-secondary/15" : "border bg-[var(--surface-subtle)]"
                  }`}
                >
                  <span>
                    {s.name} <span className="text-foreground-muted">({formatDuration(s.durationMinutes)})</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {formatCurrency(s.price)}
                    {checked && <Check className="h-4 w-4 text-secondary-light" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {value.professionalId && value.serviceIds.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor={`${htmlId}-date`}>Data</Label>
          <Input
            id={`${htmlId}-date`}
            type="date"
            value={value.date}
            min={shopNow().toISOString().slice(0, 10)}
            onChange={(e) => {
              onChange({ ...value, date: e.target.value, slot: null });
              void load(value.professionalId, e.target.value, duration);
            }}
            className="max-w-xs"
          />
          {loading && <p className="text-sm text-foreground-muted">Carregando horários...</p>}
          {!loading && slots.length === 0 && <p className="text-sm text-foreground-muted">Nenhum horário disponível nesta data (clique em um serviço para carregar).</p>}
          <div className="flex flex-wrap gap-2">
            {slots.map((slot) => {
              const taken = slotIsBusy(slot);
              return (
                <button
                  key={slot.iso}
                  type="button"
                  disabled={taken}
                  title={taken ? "Já escolhido em outro horário desta marcação" : undefined}
                  onClick={() => onChange({ ...value, slot })}
                  className={`rounded-xl border px-4 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    value.slot?.iso === slot.iso
                      ? "border-secondary bg-secondary/20 text-foreground"
                      : "border bg-[var(--surface-subtle)] text-foreground-muted hover:bg-[var(--surface-subtle-hover)]"
                  }`}
                >
                  {slot.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={`${htmlId}-notes`}>Observação deste horário</Label>
        <textarea
          id={`${htmlId}-notes`}
          value={value.notes}
          onChange={(e) => onChange({ ...value, notes: e.target.value })}
          rows={2}
          maxLength={500}
          placeholder="Ex.: manicure da filha Ana (opcional)"
          className="w-full rounded-xl border bg-[var(--surface-subtle)] p-3 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60"
        />
      </div>

      {services.length > 0 && (
        <p className="text-xs text-foreground-muted">
          {services.map((s) => s.name).join(", ")} · {formatDuration(duration)} · {formatCurrency(price)}
        </p>
      )}
    </div>
  );
}
