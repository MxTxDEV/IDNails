"use client";

import { shopNow } from "@/lib/shop-time";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Repeat, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { getAvailableSlotsForAdminAction } from "@/actions/availability";
import { createAppointmentAsAdmin, createAppointmentsAsAdmin } from "@/actions/appointments";
import { quickCreateCustomerAction } from "@/actions/customers";
import { createRecurringAppointmentAsAdminAction } from "@/actions/recurring-appointments";
import { RecurrenceFields, type RecurrenceValue } from "@/components/recurrence-fields";
import { ExtraEntry, type BusyRange, type ExtraBooking } from "./extra-entry";

/** Máximo de horários numa marcação só (o principal + extras) — o mesmo limite do servidor. */
const MAX_BOOKINGS = 5;

type Service = { id: string; name: string; price: number; durationMinutes: number };
type Professional = { id: string; name: string; services: Service[] };
type Customer = { id: string; fullName: string; whatsapp: string; notes?: string | null };
type Slot = { iso: string; label: string };

function todayIso() {
  return shopNow().toISOString().slice(0, 10);
}

export type BookingPrefill = { date?: string; time?: string; professionalId?: string; outside?: boolean };

export function AdminBookingForm({
  professionals,
  customers: initialCustomers,
  prefill,
}: {
  professionals: Professional[];
  customers: Customer[];
  /** Vem do clique num horário livre do calendário. */
  prefill?: BookingPrefill;
}) {
  const router = useRouter();
  const [customers, setCustomers] = useState(initialCustomers);
  const [customerId, setCustomerId] = useState("");
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [newName, setNewName] = useState("");
  const [newWhatsapp, setNewWhatsapp] = useState("");
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [savingCustomer, startCustomerTransition] = useTransition();
  const [walkIn, setWalkIn] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceValue | null>(null);
  const [walkInName, setWalkInName] = useState("");
  const [notes, setNotes] = useState("");
  const [professionalId, setProfessionalId] = useState(prefill?.professionalId ?? "");
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [date, setDate] = useState(prefill?.date ?? todayIso());
  // Horário pedido pelo calendário: assim que os serviços definem a duração e
  // os horários livres carregam, seleciona o que bate com ele (se couber).
  const desiredTime = prefill?.time ?? null;
  const [desiredMissed, setDesiredMissed] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [extras, setExtras] = useState<ExtraBooking[]>([]);
  // Fora do expediente (e no intervalo): o painel pode marcar das 05h às 22h, além do horário do profissional.
  const [outsideHours, setOutsideHours] = useState(prefill?.outside ?? false);

  const professional = professionals.find((b) => b.id === professionalId) ?? null;
  const selectedServices = useMemo(
    () => professional?.services.filter((s) => serviceIds.includes(s.id)) ?? [],
    [professional, serviceIds]
  );
  const hasClient = walkIn ? walkInName.trim().length >= 2 : Boolean(customerId);
  // Recorrência é de cliente cadastrado e de um serviço por vez (a série repete "o mesmo serviço").
  const recurringBlockedReason = walkIn
    ? "Cliente não cadastrado não pode ter recorrência — cadastre o cliente."
    : extras.length > 0
      ? "Com mais de um horário na mesma marcação não dá pra repetir — remova os horários extras."
      : serviceIds.length > 1
        ? "A recorrência repete um serviço só — deixe um serviço selecionado."
        : null;
  const useRecurring = recurring && !recurringBlockedReason;
  const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0);
  const totalDuration = selectedServices.reduce((sum, s) => sum + s.durationMinutes, 0);
  const selectedCustomer = walkIn ? null : (customers.find((c) => c.id === customerId) ?? null);
  const customerNote = selectedCustomer?.notes?.trim() || null;

  // Faixas já ocupadas por cada bloco desta marcação — um bloco não pode pegar o horário do outro.
  const mainRange: BusyRange | null =
    selectedSlot && professionalId && totalDuration > 0
      ? { professionalId, start: Date.parse(selectedSlot.iso), end: Date.parse(selectedSlot.iso) + totalDuration * 60_000 }
      : null;
  const extraRanges = extras.map((extra): BusyRange | null => {
    if (!extra.slot || !extra.professionalId) return null;
    const professionalOfExtra = professionals.find((b) => b.id === extra.professionalId);
    const minutes = professionalOfExtra?.services.filter((s) => extra.serviceIds.includes(s.id)).reduce((sum, s) => sum + s.durationMinutes, 0) ?? 0;
    if (minutes === 0) return null;
    const start = Date.parse(extra.slot.iso);
    return { professionalId: extra.professionalId, start, end: start + minutes * 60_000 };
  });
  const busyFor = (skip: number | "main"): BusyRange[] =>
    [skip === "main" ? null : mainRange, ...extraRanges.filter((_, i) => i !== skip)].filter((r): r is BusyRange => r !== null);
  const extrasReady = extras.every((extra) => extra.professionalId && extra.serviceIds.length > 0 && extra.slot);

  const isSlotBusy = (slot: Slot) => {
    const start = Date.parse(slot.iso);
    const end = start + totalDuration * 60_000;
    return busyFor("main").some((r) => r.professionalId === professionalId && start < r.end && r.start < end);
  };

  function addExtra() {
    // Já nasce com o mesmo profissional e dia do principal; basta escolher serviço e horário.
    setExtras((prev) => [...prev, { key: Math.random().toString(36).slice(2, 10), professionalId, serviceIds: [], date, slot: null, notes: "" }]);
  }

  async function refreshSlots(nextProfessionalId: string, nextDate: string, duration: number, outside = outsideHours) {
    if (!nextProfessionalId || duration === 0) {
      setSlots([]);
      return;
    }
    setLoadingSlots(true);
    setSelectedSlot(null);
    try {
      const result = await getAvailableSlotsForAdminAction(nextProfessionalId, nextDate, duration, outside);
      setSlots(result);
      if (desiredTime && nextDate === (prefill?.date ?? nextDate)) {
        const match = result.find((slot) => slot.label === desiredTime) ?? null;
        setSelectedSlot(match);
        setDesiredMissed(!match);
      }
    } finally {
      setLoadingSlots(false);
    }
  }

  function createCustomer() {
    setCustomerError(null);
    startCustomerTransition(async () => {
      const result = await quickCreateCustomerAction({ fullName: newName, whatsapp: newWhatsapp });
      if (!result.ok || !result.data) {
        setCustomerError(result.ok ? "Erro inesperado." : result.error);
        return;
      }
      const created = result.data;
      setCustomers((prev) =>
        prev.some((c) => c.id === created.id)
          ? prev
          : [...prev, { id: created.id, fullName: created.fullName, whatsapp: created.whatsapp }].sort((a, b) =>
              a.fullName.localeCompare(b.fullName, "pt-BR")
            )
      );
      setCustomerId(created.id);
      setCreatingCustomer(false);
      setNewName("");
      setNewWhatsapp("");
      toast.success(created.alreadyExisted ? `${created.fullName} já era cliente — selecionado.` : `${created.fullName} cadastrado e selecionado.`);
    });
  }

  function submit() {
    if (!hasClient || !professionalId || !selectedSlot || serviceIds.length === 0) return;
    setError(null);
    if (useRecurring) {
      if (!recurrence?.valid) {
        setError(recurrence?.checking ? "Aguarde a conferência da agenda." : "Confira a recorrência: precisa haver ao menos uma data livre.");
        return;
      }
      startTransition(async () => {
        const result = await createRecurringAppointmentAsAdminAction({
          customerId,
          professionalId,
          serviceId: serviceIds[0],
          startDate: recurrence.dates[0],
          startTime: selectedSlot.label,
          frequencyUnit: recurrence.frequencyUnit,
          intervalValue: recurrence.intervalValue,
          dates: recurrence.dates,
          manualDates: recurrence.manualDates,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success("Recorrência criada.");
        router.push(`/admin/recurring-appointments/${result.data!.id}`);
      });
      return;
    }
    if (extras.length > 0) {
      if (!extrasReady) {
        setError("Complete os horários extras (profissional, serviço e horário) ou remova os que não vai usar.");
        return;
      }
      startTransition(async () => {
        const client = walkIn ? { walkInName: walkInName.trim() } : { customerId };
        const result = await createAppointmentsAsAdmin([
          { ...client, professionalId, serviceIds, startTimeIso: selectedSlot.iso, notes: notes.trim() || undefined },
          ...extras.map((extra) => ({
            ...client,
            professionalId: extra.professionalId,
            serviceIds: extra.serviceIds,
            startTimeIso: extra.slot!.iso,
            notes: extra.notes.trim() || undefined,
          })),
        ], { allowOutsideHours: outsideHours });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(`${extras.length + 1} horários marcados.`);
        router.push("/admin/appointments");
      });
      return;
    }
    startTransition(async () => {
      const result = await createAppointmentAsAdmin({
        ...(walkIn ? { walkInName: walkInName.trim() } : { customerId }),
        professionalId,
        serviceIds,
        startTimeIso: selectedSlot.iso,
        notes: notes.trim() || undefined,
      }, { allowOutsideHours: outsideHours });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/admin/appointments");
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={walkIn ? "booking-walkin" : "booking-customer"}>Cliente</Label>
              {walkIn ? (
                <Input
                  id="booking-walkin"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="Nome do cliente (sem cadastro)"
                  maxLength={120}
                />
              ) : (
                <Select id="booking-customer" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="">Selecione um cliente</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} — {c.whatsapp}
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1">
                <label className="flex items-center gap-2 text-xs text-foreground-muted">
                  <input
                    type="checkbox"
                    checked={walkIn}
                    onChange={(e) => {
                      setWalkIn(e.target.checked);
                      setCreatingCustomer(false);
                    }}
                    className="h-3.5 w-3.5"
                  />
                  Cliente não cadastrado (só o nome)
                </label>
                {!walkIn && (
                  <button
                    type="button"
                    onClick={() => setCreatingCustomer((open) => !open)}
                    className="flex items-center gap-1 text-xs text-secondary-light hover:underline"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> {creatingCustomer ? "Fechar" : "Novo cliente"}
                  </button>
                )}
              </div>
              {customerNote && (
                <div className="mt-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs">
                  <p className="font-medium text-foreground">Observação no cadastro de {selectedCustomer?.fullName}:</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-foreground-muted">{customerNote}</p>
                  {!notes.includes(customerNote) && (
                    <button type="button" onClick={() => setNotes((prev) => (prev.trim() ? `${prev.trim()}\n${customerNote}` : customerNote))} className="mt-1.5 text-secondary-light hover:underline">
                      Usar no agendamento
                    </button>
                  )}
                </div>
              )}
              {creatingCustomer && !walkIn && (
                <div className="mt-2 space-y-2 rounded-xl border p-3">
                  <p className="text-xs font-medium text-foreground">Cadastrar novo cliente</p>
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nome completo"
                    aria-label="Nome do novo cliente"
                    maxLength={120}
                  />
                  <Input
                    value={newWhatsapp}
                    onChange={(e) => setNewWhatsapp(e.target.value)}
                    placeholder="WhatsApp (DD) 9XXXX-XXXX"
                    aria-label="WhatsApp do novo cliente"
                    inputMode="tel"
                  />
                  {customerError && <p className="text-xs text-danger">{customerError}</p>}
                  <Button type="button" size="sm" onClick={createCustomer} disabled={savingCustomer || newName.trim().length < 2 || newWhatsapp.trim().length < 8}>
                    {savingCustomer ? "Cadastrando..." : "Cadastrar e selecionar"}
                  </Button>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="booking-professional">Profissional</Label>
              <Select
                id="booking-professional"
                value={professionalId}
                onChange={(e) => {
                  setProfessionalId(e.target.value);
                  setServiceIds([]);
                  refreshSlots(e.target.value, date, 0);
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
          </div>

          {professional && (
            <div className="space-y-2">
              <Label>Serviços</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {professional.services.map((s) => {
                  const checked = serviceIds.includes(s.id);
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => {
                        const next = checked ? serviceIds.filter((id) => id !== s.id) : [...serviceIds, s.id];
                        setServiceIds(next);
                        const dur = professional.services
                          .filter((svc) => next.includes(svc.id))
                          .reduce((sum, svc) => sum + svc.durationMinutes, 0);
                        refreshSlots(professionalId, date, dur);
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

          {professionalId && serviceIds.length > 0 && (
            <div className="space-y-2">
              <Label>Data</Label>
              <label className="flex items-center gap-2 text-xs text-foreground-muted">
                <input
                  type="checkbox"
                  checked={outsideHours}
                  onChange={(e) => {
                    setOutsideHours(e.target.checked);
                    // Os horários mudam (mais ou menos opções): recarrega e limpa a escolha de cada bloco.
                    setExtras((prev) => prev.map((extra) => ({ ...extra, slot: null })));
                    refreshSlots(professionalId, date, totalDuration, e.target.checked);
                  }}
                  className="h-3.5 w-3.5"
                />
                Agendar mesmo fora do expediente, em feriado ou folga (05h às 22h)
              </label>
              <Input
                type="date"
                value={date}
                min={todayIso()}
                onChange={(e) => {
                  setDate(e.target.value);
                  refreshSlots(professionalId, e.target.value, totalDuration);
                }}
                className="max-w-xs"
              />
              {loadingSlots && <p className="text-sm text-foreground-muted">Carregando horários...</p>}
              {!loadingSlots && slots.length === 0 && (
                <p className="text-sm text-foreground-muted">Nenhum horário disponível nesta data.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {slots.map((slot) => (
                  <button
                    key={slot.iso}
                    type="button"
                    disabled={isSlotBusy(slot)}
                    onClick={() => setSelectedSlot(slot)}
                    className={`rounded-xl border px-4 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      selectedSlot?.iso === slot.iso
                        ? "border-secondary bg-secondary/20 text-foreground"
                        : "border bg-[var(--surface-subtle)] text-foreground-muted hover:bg-[var(--surface-subtle-hover)]"
                    }`}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {extras.map((extra, i) => (
            <ExtraEntry
              key={extra.key}
              index={i}
              value={extra}
              professionals={professionals}
              busy={busyFor(i)}
              allowOutsideHours={outsideHours}
              onChange={(next) => setExtras((prev) => prev.map((e, j) => (j === i ? next : e)))}
              onRemove={() => setExtras((prev) => prev.filter((_, j) => j !== i))}
            />
          ))}
          {!useRecurring && extras.length < MAX_BOOKINGS - 1 && (
            <button
              type="button"
              onClick={addExtra}
              disabled={!professionalId}
              className="flex items-center gap-1.5 rounded-xl border border-dashed border-secondary/60 px-3 py-2 text-sm text-secondary-light hover:bg-secondary/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Adicionar outro horário (mesmo cliente)
            </button>
          )}

          <div className="space-y-2">
            <label className={`flex items-center gap-2 text-sm ${recurringBlockedReason ? "text-foreground-muted" : "text-foreground"}`}>
              <input
                type="checkbox"
                checked={useRecurring}
                disabled={!!recurringBlockedReason}
                onChange={(e) => setRecurring(e.target.checked)}
                className="h-4 w-4"
              />
              <Repeat className="h-4 w-4 text-secondary-light" />
              Cliente recorrente — repetir este agendamento
            </label>
            {recurringBlockedReason && <p className="text-xs text-foreground-muted">{recurringBlockedReason}</p>}
            {useRecurring && (
              <>
                <RecurrenceFields startDate={date} professionalId={professionalId} serviceId={serviceIds[0] ?? ""} startTime={selectedSlot?.label ?? ""} onChange={setRecurrence} />
                <p className="text-xs text-foreground-muted">
                  Como foi você quem criou, a recorrência já nasce ativa: os horários são confirmados na hora. Datas em que o profissional já tem outro
                  compromisso ficam de fora (aparecem com aviso) e o cliente recebe uma única mensagem com as datas.
                </p>
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="booking-notes">Observação</Label>
            <textarea
              id="booking-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={useRecurring}
              rows={2}
              maxLength={500}
              placeholder={useRecurring ? "Observação vale só para agendamentos avulsos" : walkIn ? "Ex.: telefone, detalhes do atendimento (opcional)" : "Opcional"}
              className="w-full rounded-xl border bg-[var(--surface-subtle)] p-3 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60"
            />
          </div>

          {desiredTime && !selectedSlot && serviceIds.length === 0 && (
            <p className="text-sm text-foreground-muted">
              Horário escolhido no calendário: <strong className="text-foreground">{desiredTime}</strong> — selecione os serviços pra confirmar.
            </p>
          )}
          {desiredMissed && (
            <p className="text-sm text-warning">
              O horário {desiredTime} não comporta esses serviços. Escolha outro horário abaixo.
            </p>
          )}

          {error && <p className="text-sm text-danger">{error}</p>}
          <Button onClick={submit} disabled={pending || !selectedSlot || !hasClient || !extrasReady} className="w-full sm:w-auto">
            {pending ? "Criando..." : useRecurring ? "Criar agendamento recorrente" : extras.length > 0 ? `Criar ${extras.length + 1} agendamentos` : "Criar agendamento"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2">
          <p className="text-sm font-medium text-foreground">Resumo</p>
          <p className="text-sm text-foreground-muted">Serviços: {selectedServices.map((s) => s.name).join(", ") || "—"}</p>
          <p className="text-sm text-foreground-muted">Duração total: {formatDuration(totalDuration)}</p>
          <p className="text-base font-semibold text-secondary-light">{formatCurrency(totalPrice)}</p>
        </CardContent>
      </Card>
    </div>
  );
}
