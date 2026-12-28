"use client";

import { shopNow } from "@/lib/shop-time";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, MessageCircle, Plus, X } from "lucide-react";
import { NailPolish } from "@/components/icons/nail-polish";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency, formatDuration, formatDate } from "@/lib/utils";
import { getAvailableSlotsAction } from "@/actions/availability";
import { createAppointmentAsCustomer, createAppointmentsAsCustomer } from "@/actions/appointments";
import { WaitlistJoinForm } from "./waitlist-join-form";

type Service = { id: string; name: string; price: number; durationMinutes: number };
type Professional = { id: string; name: string; photoUrl: string | null; specialties: string[]; services: Service[] };
type Slot = { iso: string; label: string };

/** Horário já montado que espera o envio junto com o atual (ex: manicure sua + manicure da filha). */
type CartItem = {
  professionalId: string;
  professionalName: string;
  serviceIds: string[];
  serviceNames: string;
  date: string;
  slot: Slot;
  notes: string;
  price: number;
  durationMinutes: number;
};

const MAX_BOOKINGS = 5;

const STEPS = ["Profissional", "Serviços", "Data e hora", "Resumo"] as const;

function todayIso() {
  return shopNow().toISOString().slice(0, 10);
}

export function BookingWizard({ professionals, companySlug, whatsapp }: { professionals: Professional[]; companySlug: string; whatsapp: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [professionalId, setProfessionalId] = useState<string | null>(null);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [date, setDate] = useState(todayIso());
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [pending, startTransition] = useTransition();
  const lastRequest = useRef(0);

  const professional = professionals.find((b) => b.id === professionalId) ?? null;
  const selectedServices = useMemo(
    () => professional?.services.filter((s) => serviceIds.includes(s.id)) ?? [],
    [professional, serviceIds]
  );
  const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0);
  const totalDuration = selectedServices.reduce((sum, s) => sum + s.durationMinutes, 0);

  async function loadSlots(nextDate: string) {
    if (!professionalId || totalDuration === 0) return;
    // Trocar de dia rápido dispara várias buscas: só a última vale, senão apareceriam horários de outro dia.
    const request = ++lastRequest.current;
    setLoadingSlots(true);
    setSelectedSlot(null);
    setSlots([]);
    try {
      const result = await getAvailableSlotsAction(professionalId, nextDate, totalDuration);
      if (request === lastRequest.current) setSlots(result);
    } finally {
      if (request === lastRequest.current) setLoadingSlots(false);
    }
  }

  function pickDate(next: string) {
    setDate(next);
    if (next) void loadSlots(next);
  }

  async function goToStep3() {
    setStep(2);
    await loadSlots(date);
  }

  // Horários já guardados no carrinho: o mesmo profissional não pode ser marcado em cima deles.
  const slotTakenByCart = (slot: Slot) => {
    const start = Date.parse(slot.iso);
    const end = start + totalDuration * 60_000;
    return cart.some((item) => {
      const itemStart = Date.parse(item.slot.iso);
      return item.professionalId === professionalId && start < itemStart + item.durationMinutes * 60_000 && itemStart < end;
    });
  };

  /** Guarda o horário atual e volta pro começo pra escolher mais um (outro profissional, outro serviço ou outro horário). */
  function addAnother() {
    if (!professional || !selectedSlot) return;
    setCart((prev) => [
      ...prev,
      {
        professionalId: professional.id,
        professionalName: professional.name,
        serviceIds,
        serviceNames: selectedServices.map((s) => s.name).join(", "),
        date,
        slot: selectedSlot,
        notes: notes.trim(),
        price: totalPrice,
        durationMinutes: totalDuration,
      },
    ]);
    setProfessionalId(null);
    setServiceIds([]);
    setSlots([]);
    setSelectedSlot(null);
    setNotes("");
    setStep(0);
  }

  function submit() {
    if (!professionalId || !selectedSlot) return;
    setSubmitError(null);
    startTransition(async () => {
      const current = { professionalId, serviceIds, startTimeIso: selectedSlot.iso, notes: notes.trim() || undefined };
      const result =
        cart.length > 0
          ? await createAppointmentsAsCustomer([
              ...cart.map((item) => ({ professionalId: item.professionalId, serviceIds: item.serviceIds, startTimeIso: item.slot.iso, notes: item.notes || undefined })),
              current,
            ])
          : await createAppointmentAsCustomer(current);
      if (!result.ok) {
        setSubmitError(result.error);
        return;
      }
      router.push(`/portal/${companySlug}/appointments?success=1`);
    });
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center gap-1 text-xs text-foreground-muted sm:gap-2">
        {STEPS.map((label, i) => (
          <div key={label} className="flex min-w-0 items-center gap-1 sm:gap-2">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                i <= step ? "bg-secondary-dark text-white" : "bg-[var(--surface-subtle)] text-foreground-muted"
              }`}
            >
              {i + 1}
            </span>
            <span className={`truncate ${i === step ? "font-semibold text-foreground sm:font-normal" : "hidden sm:inline"}`}>{label}</span>
            {i < STEPS.length - 1 && <span className="h-px w-3 shrink-0 bg-[var(--border-glass)] sm:mx-1 sm:w-6" />}
          </div>
        ))}
      </div>

      {cart.length > 0 && step < 3 && (
        <p className="rounded-xl border border-secondary/40 bg-secondary/10 p-3 text-sm text-foreground">
          Você já separou {cart.length} {cart.length === 1 ? "horário" : "horários"}. Escolha o próximo — eles serão enviados juntos no final.
        </p>
      )}

      {step === 0 && (
        <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4">
          {professionals.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                // Tocar já avança: escolher a profissional é a única decisão desta etapa.
                if (professionalId !== b.id) setServiceIds([]);
                setProfessionalId(b.id);
                setStep(1);
              }}
              className="block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <Card className={`cursor-pointer ${professionalId === b.id ? "ring-2 ring-secondary" : ""}`}>
                <CardContent className="flex items-center gap-3 p-3.5 sm:gap-4 sm:p-5">
                  <div className="flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-gradient-to-br from-secondary-light to-secondary-dark text-xl font-semibold text-white">
                    {b.name.slice(0, 1)}
                  </div>
                  <div>
                    <p className="font-medium text-foreground">{b.name}</p>
                    <p className="text-xs text-foreground-muted">{b.specialties.join(", ") || "Profissional"}</p>
                  </div>
                  {professionalId === b.id && <Check className="ml-auto h-5 w-5 text-secondary-light" />}
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      )}

      {step === 1 && professional && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
            {professional.services.map((s) => {
              const checked = serviceIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    setServiceIds((prev) => (checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]))
                  }
                  className="block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <Card className={`cursor-pointer ${checked ? "ring-2 ring-secondary" : ""}`}>
                    <CardContent className="flex items-center justify-between px-3.5 py-3 sm:p-5">
                      <div className="flex items-center gap-3">
                        <NailPolish className="h-4 w-4 text-secondary-light" />
                        <div>
                          <p className="text-sm font-medium text-foreground">{s.name}</p>
                          <p className="text-xs text-foreground-muted">{formatDuration(s.durationMinutes)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-foreground">{formatCurrency(s.price)}</span>
                        {checked && <Check className="h-4 w-4 text-secondary-light" />}
                      </div>
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>
          <StepBar
            summary={serviceIds.length > 0 ? `${formatCurrency(totalPrice)}, ${formatDuration(totalDuration)}` : "Escolha um ou mais serviços"}
            onBack={() => setStep(0)}
            onNext={goToStep3}
            disabled={serviceIds.length === 0}
          />
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="scroll-row flex gap-1.5 pb-1 md:flex-wrap" role="group" aria-label="Escolha o dia">
            {nextDays(todayIso(), 14).map((d) => (
              <button
                key={d.iso}
                type="button"
                aria-pressed={date === d.iso}
                onClick={() => pickDate(d.iso)}
                className={`flex h-16 w-14 flex-col items-center justify-center rounded-xl border text-[11px] font-medium transition-colors active:scale-95 ${
                  date === d.iso ? "border-transparent bg-secondary-dark text-white" : "bg-[var(--background-elevated)] text-foreground-muted"
                }`}
              >
                {d.weekday}
                <span className={`text-lg font-semibold leading-6 ${date === d.iso ? "" : "text-foreground"}`}>{d.day}</span>
              </button>
            ))}
          </div>
          <label className="flex max-w-xs items-center gap-2 text-sm text-foreground-muted">
            <span className="shrink-0">Outra data</span>
            <Input type="date" value={date} min={todayIso()} onChange={(e) => pickDate(e.target.value)} />
          </label>

          {loadingSlots && <p className="text-sm text-foreground-muted">Carregando horários...</p>}
          {!loadingSlots && slots.length === 0 && professionalId && selectedServices[0] && (
            <div className="space-y-2">
              <p className="text-sm text-foreground-muted">Nenhum horário disponível nesta data. Tente outro dia.</p>
              {selectedServices.length > 1 && (
                <p className="text-xs text-foreground-muted">
                  A lista de espera funciona para um serviço por vez — sua entrada será para {selectedServices[0].name}.
                </p>
              )}
              <WaitlistJoinForm
                serviceId={selectedServices[0].id}
                serviceName={selectedServices.map((s) => s.name).join(", ")}
                professionalId={professionalId}
                professionalName={professional?.name ?? ""}
                date={date}
              />
            </div>
          )}
          <div className="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
            {slots.map((slot) => (
              <button
                key={slot.iso}
                type="button"
                disabled={slotTakenByCart(slot)}
                onClick={() => {
                  setSelectedSlot(slot);
                  setStep(3);
                }}
                className={`h-11 rounded-xl border text-sm font-semibold transition-colors active:scale-95 sm:px-4 disabled:cursor-not-allowed disabled:opacity-40 ${
                  selectedSlot?.iso === slot.iso
                    ? "border-secondary bg-secondary/20 text-foreground"
                    : "border bg-[var(--background-elevated)] text-foreground hover:bg-[var(--surface-subtle-hover)]"
                }`}
              >
                {slot.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>
              <ChevronLeft className="h-4 w-4" /> Voltar
            </Button>
            {selectedSlot && (
              <Button onClick={() => setStep(3)}>Continuar às {selectedSlot.label}</Button>
            )}
          </div>
        </div>
      )}

      {step === 3 && professional && selectedSlot && (
        <Card>
          <CardContent className="space-y-4">
            <h2 className="text-lg font-semibold text-foreground">{cart.length > 0 ? `Confirme seus ${cart.length + 1} agendamentos` : "Confirme seu agendamento"}</h2>
            {cart.map((item, i) => (
              <div key={`${item.slot.iso}-${i}`} className="flex items-start justify-between gap-3 rounded-xl border bg-[var(--surface-subtle)] p-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    {formatDate(item.date)} às {item.slot.label} · {item.professionalName}
                  </p>
                  <p className="text-foreground-muted">
                    {item.serviceNames} · {formatCurrency(item.price)}
                  </p>
                  {item.notes && <p className="italic text-foreground-muted">📝 {item.notes}</p>}
                </div>
                <button type="button" onClick={() => setCart((prev) => prev.filter((_, j) => j !== i))} className="shrink-0 text-danger" aria-label="Remover este horário">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-foreground-muted">Profissional</dt>
                <dd className="font-medium text-foreground">{professional.name}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground-muted">Serviços</dt>
                <dd className="text-right font-medium text-foreground">
                  {selectedServices.map((s) => s.name).join(", ")}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground-muted">Data</dt>
                <dd className="font-medium text-foreground">{formatDate(date)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground-muted">Horário</dt>
                <dd className="font-medium text-foreground">{selectedSlot.label}</dd>
              </div>
              <div className="flex justify-between border-t pt-2">
                <dt className="text-foreground-muted">Valor total</dt>
                <dd className="text-base font-semibold text-secondary-light">{formatCurrency(totalPrice)}</dd>
              </div>
            </dl>
            <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-3 text-sm">
              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <p className="text-foreground">
                Enviaremos a confirmação no seu WhatsApp <strong>{whatsapp}</strong>: você recebe um link para <strong>confirmar o horário</strong> antes do
                atendimento. Não é o seu número? Saia e entre de novo com o número certo.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="portal-notes" className="text-sm font-medium text-foreground-muted">
                Observação (opcional)
              </label>
              <textarea
                id="portal-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Ex.: é a manicure da minha filha Ana"
                className="w-full rounded-xl border bg-[var(--surface-subtle)] p-3 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60"
              />
            </div>
            {cart.length + 1 < MAX_BOOKINGS && (
              <button
                type="button"
                onClick={addAnother}
                className="flex items-center gap-1.5 rounded-xl border border-dashed border-secondary/60 px-3 py-2 text-sm text-secondary-light hover:bg-secondary/10"
              >
                <Plus className="h-4 w-4" /> Marcar mais um horário (outro serviço, outra pessoa ou outro dia)
              </button>
            )}
            {submitError && <p className="text-sm text-danger">{submitError}</p>}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setStep(2)} disabled={pending}>
                <ChevronLeft className="h-4 w-4" /> Voltar
              </Button>
              <Button onClick={submit} disabled={pending} className="flex-1">
                {pending ? "Enviando..." : cart.length > 0 ? `Solicitar ${cart.length + 1} agendamentos` : "Solicitar agendamento"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Os próximos dias, a partir de hoje, como botões (a data nativa continua ao lado para datas mais longe). */
function nextDays(fromIso: string, count: number) {
  const start = Date.parse(`${fromIso}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(start + i * 86_400_000);
    return { iso: day.toISOString().slice(0, 10), weekday: i === 0 ? "Hoje" : WEEKDAYS[day.getUTCDay()], day: day.getUTCDate() };
  });
}

/** Resumo + Continuar: no celular fica preso acima do menu, para não precisar rolar a lista de serviços até o fim. */
function StepBar({ summary, onBack, onNext, disabled }: { summary: string; onBack: () => void; onNext: () => void; disabled: boolean }) {
  return (
    <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 -mx-4 flex items-center gap-2 border-t bg-[var(--background-elevated)] px-3 py-2.5 md:static md:mx-0 md:rounded-2xl md:border">
      <Button variant="ghost" onClick={onBack} aria-label="Voltar" className="px-2.5">
        <ChevronLeft className="h-5 w-5" />
      </Button>
      <p className="min-w-0 flex-1 text-sm font-medium text-foreground" aria-live="polite">
        {summary}
      </p>
      <Button disabled={disabled} onClick={onNext}>
        Continuar
      </Button>
    </div>
  );
}
