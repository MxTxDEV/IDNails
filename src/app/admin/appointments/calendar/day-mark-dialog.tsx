"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, CalendarOff, Repeat, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createDayMarksAction, deleteDayMarkAction, previewDayMarksAction } from "@/actions/day-marks";
import { MARK_COLOR, MARK_HINT, MARK_KINDS, MARK_LABEL, RECURRENCES, RECURRENCE_LABEL, isRecurrence, markReason, type MarkKind, type Recurrence } from "@/lib/day-marks";
import type { DayMarkRow } from "@/lib/data/day-marks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";

const brDate = (iso: string) => iso.split("-").reverse().join("/");
const TITLE_PLACEHOLDER: Record<MarkKind, string> = {
  HOLIDAY: "Ex: Finados",
  DAY_OFF: "Ex: Folga da Camila",
  OUT_OF_HOURS: "Ex: Manutenção, evento…",
  REMINDER: "Ex: Dentista, pagar fornecedor, ligar para a cliente…",
};

/**
 * Botão "Marcar dia" da agenda: feriado, folga, fora de expediente (só o administrador) e compromisso (toda a
 * equipe), mais a lista do que já está marcado. O profissional só vê a opção Compromisso; o administrador pode
 * deixar o compromisso privado ("Só eu vejo"). Compromisso com início e fim pode bloquear esse horário na agenda.
 */
export function DayMarkButton({
  defaultDate,
  professionals,
  upcoming,
  isAdmin,
  ownProfessionalId,
}: {
  /** Dia em foco na agenda (YYYY-MM-DD) — já vem preenchido. */
  defaultDate: string;
  professionals: { id: string; name: string }[];
  upcoming: DayMarkRow[];
  isAdmin: boolean;
  /** Profissional do usuário logado (null para quem não é profissional). */
  ownProfessionalId: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} title={isAdmin ? "Marcar feriado, folga, fora de expediente ou compromisso" : "Criar um compromisso na agenda"}>
        {isAdmin ? <CalendarOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />} {isAdmin ? "Marcar dia" : "Compromisso"}
      </Button>
      {open && (
        <DayMarkModal
          defaultDate={defaultDate}
          professionals={professionals}
          upcoming={upcoming}
          isAdmin={isAdmin}
          ownProfessionalId={ownProfessionalId}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function DayMarkModal({
  defaultDate,
  professionals,
  upcoming,
  isAdmin,
  ownProfessionalId,
  onClose,
}: {
  defaultDate: string;
  professionals: { id: string; name: string }[];
  upcoming: DayMarkRow[];
  isAdmin: boolean;
  ownProfessionalId: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [kind, setKind] = useState<MarkKind>(isAdmin ? "HOLIDAY" : "REMINDER");
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [title, setTitle] = useState("");
  const [partial, setPartial] = useState(false);
  const [startTime, setStartTime] = useState("12:00");
  const [endTime, setEndTime] = useState("18:00");
  // Compromisso: horário opcional (só o início, ou início e fim).
  const [reminderTime, setReminderTime] = useState(false);
  const [reminderStart, setReminderStart] = useState("09:00");
  const [reminderEnd, setReminderEnd] = useState("");
  // Compromisso com horário bloqueia a agenda (ninguém agenda ali) — ligado por padrão; privado só vale para o admin.
  const [blockSlot, setBlockSlot] = useState(true);
  const [isPrivate, setIsPrivate] = useState(true);
  // Compromisso que se repete: "" = não repete.
  const [recurrence, setRecurrence] = useState<Recurrence | "">("");
  const [recurrenceUntil, setRecurrenceUntil] = useState("");
  // Linha da lista que está perguntando "só este dia ou todos?" antes de apagar.
  const [askingId, setAskingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{ appointments: number; examples: string[] } | null>(null);

  const isReminder = kind === "REMINDER";
  // Profissional só cria compromisso para si (o servidor também força isso); o administrador escolhe: só ele
  // (privado), a equipe toda ou um profissional.
  const canPickProfessional = isAdmin && (isReminder || (kind !== "HOLIDAY" && professionals.length > 0));
  const onlyMe = isReminder && isAdmin && isPrivate;
  const blocks = isReminder && reminderTime && blockSlot;
  const kinds = isAdmin ? MARK_KINDS : (["REMINDER"] as const);
  const input = {
    kind,
    startDate,
    endDate: isReminder && recurrence ? "" : endDate,
    professionalId: canPickProfessional ? professionalId : "",
    onlyMe,
    blocksSlot: blocks,
    recurrence: isReminder ? recurrence : "",
    recurrenceUntil: isReminder && recurrence ? recurrenceUntil : "",
    title,
    startTime: kind === "OUT_OF_HOURS" && partial ? startTime : isReminder && reminderTime ? reminderStart : "",
    endTime: kind === "OUT_OF_HOURS" && partial ? endTime : isReminder && reminderTime ? reminderEnd : "",
  };

  function save(acknowledged: boolean) {
    setError(null);
    startTransition(async () => {
      // Compromisso só fecha a agenda se bloquear o horário; sem isso não há agendamento para avisar.
      if (!acknowledged && (!isReminder || blocks)) {
        const preview = await previewDayMarksAction(input);
        if (!preview.ok) return setError(preview.error);
        if ((preview.data?.appointments ?? 0) > 0) {
          setWarning({ appointments: preview.data!.appointments, examples: preview.data!.examples });
          return;
        }
      }
      const result = await createDayMarksAction(input);
      if (result.ok) {
        toast.success(
          isReminder
            ? `Compromisso salvo${(result.data?.days ?? 1) > 1 ? ` em ${result.data?.days} dias` : ""}.`
            : `${MARK_LABEL[kind]} marcado${(result.data?.days ?? 1) > 1 ? ` em ${result.data?.days} dias` : ""}.`
        );
        router.refresh();
        onClose();
      } else {
        setWarning(null);
        setError(result.error);
      }
    });
  }

  function remove(id: string, occurrenceDate?: string) {
    setAskingId(null);
    startTransition(async () => {
      const result = await deleteDayMarkAction(id, occurrenceDate);
      if (result.ok) {
        toast.success("Removido da agenda.");
        router.refresh();
      } else toast.error(result.error);
    });
  }

  return (
    <Modal
      title={isAdmin ? "Marcar dia na agenda" : "Compromissos da agenda"}
      icon={isAdmin ? <CalendarOff className="h-5 w-5 text-secondary-light" /> : <Bell className="h-5 w-5 text-secondary-light" />} 
      onClose={onClose}
      busy={pending}
      className="max-w-xl"
    >
      <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
        {isAdmin && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Tipo de marcação">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k);
                // Cada tipo começa valendo para a manicure toda.
                setProfessionalId("");
                setWarning(null);
              }}
              className={cn(
                "rounded-xl border p-3 text-left text-sm transition-colors",
                kind === k ? MARK_COLOR[k].chip : "text-foreground-muted hover:bg-[var(--surface-subtle-hover)]"
              )}
            >
              <span className="flex items-center gap-2 font-medium">
                <span className={cn("h-2.5 w-2.5 rounded-full", MARK_COLOR[k].dot)} /> {MARK_LABEL[k]}
              </span>
            </button>
          ))}
        </div>
        )}
        <p className="text-xs text-foreground-muted">{MARK_HINT[kind]}</p>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="mark-start">{endDate ? "De" : "Dia"}</Label>
            <Input id="mark-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          {!(isReminder && recurrence) && (
            <div className="space-y-1.5">
              <Label htmlFor="mark-end">Até (opcional)</Label>
              <Input id="mark-end" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          )}
        </div>

        {canPickProfessional && (
          <div className="space-y-1.5">
            <Label htmlFor="mark-professional">Vale para</Label>
            <Select id="mark-professional" value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
              <option value="">{isReminder ? "Toda a equipe" : "Toda a manicure"}</option>
              {professionals.map((b) => (
                <option key={b.id} value={b.id}>
                  Só {b.name}
                </option>
              ))}
            </Select>
            {isReminder && <p className="text-xs text-foreground-muted">Quem fica indisponível se o compromisso bloquear o horário.</p>}
          </div>
        )}

        {kind === "OUT_OF_HOURS" && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={partial} onChange={(e) => setPartial(e.target.checked)} className="h-4 w-4" />
              Só em um horário do dia (em vez do dia todo)
            </label>
            {partial && (
              <div className="flex items-center gap-2">
                <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-32" aria-label="Início" />
                <span className="text-sm text-foreground-muted">até</span>
                <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-32" aria-label="Fim" />
              </div>
            )}
          </div>
        )}

        {isReminder && (
          <div className="space-y-1.5">
            <Label htmlFor="mark-recurrence" className="flex items-center gap-1.5">
              <Repeat className="h-3.5 w-3.5" /> Repetir
            </Label>
            <Select id="mark-recurrence" value={recurrence} onChange={(e) => setRecurrence(isRecurrence(e.target.value) ? e.target.value : "")}>
              <option value="">Não repete</option>
              {RECURRENCES.map((r) => (
                <option key={r} value={r}>
                  {RECURRENCE_LABEL[r]}
                </option>
              ))}
            </Select>
            {recurrence && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs text-foreground-muted">
                  {recurrence === "WEEKLY"
                    ? "Repete no mesmo dia da semana, a partir do dia escolhido."
                    : "Repete no mesmo dia do mês, a partir do dia escolhido (mês sem esse dia usa o último dia)."}
                </p>
                <Label htmlFor="mark-until">Repetir até (opcional — em branco = sem fim)</Label>
                <Input id="mark-until" type="date" value={recurrenceUntil} min={startDate} onChange={(e) => setRecurrenceUntil(e.target.value)} className="max-w-48" />
              </div>
            )}
          </div>
        )}

        {isReminder && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={reminderTime} onChange={(e) => setReminderTime(e.target.checked)} className="h-4 w-4" />
              Definir um horário (em vez do dia todo)
            </label>
            {reminderTime && (
              <div className="flex flex-wrap items-center gap-2">
                <Input type="time" value={reminderStart} onChange={(e) => setReminderStart(e.target.value)} className="w-32" aria-label="Horário" />
                <span className="text-sm text-foreground-muted">{blockSlot ? "até" : "até (opcional)"}</span>
                <Input type="time" value={reminderEnd} onChange={(e) => setReminderEnd(e.target.value)} className="w-32" aria-label={blockSlot ? "Fim" : "Fim (opcional)"} />
              </div>
            )}
            {reminderTime && (
              <label className="flex items-start gap-2 text-sm text-foreground">
                <input type="checkbox" checked={blockSlot} onChange={(e) => setBlockSlot(e.target.checked)} className="mt-0.5 h-4 w-4" />
                <span>
                  Bloquear esse horário na agenda
                  <span className="block text-xs text-foreground-muted">Ninguém consegue agendar nesse intervalo (precisa de início e fim). Desmarque para ser só uma anotação.</span>
                </span>
              </label>
            )}
          </div>
        )}

        {isReminder && isAdmin && (
          <label className="flex items-start gap-2 text-sm text-foreground">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>
              Privado — só eu vejo
              <span className="block text-xs text-foreground-muted">As profissionais não veem este compromisso; se ele bloquear o horário, elas só veem o intervalo como ocupado.</span>
            </span>
          </label>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="mark-title">{isReminder ? "Nome do compromisso" : "Descrição (opcional)"}</Label>
          <Input id="mark-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={TITLE_PLACEHOLDER[kind]} maxLength={60} />
        </div>

        {warning && (
          <div className="space-y-2 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
            <p className="font-medium text-foreground">
              Já existe(m) {warning.appointments} agendamento(s) nesse período.
            </p>
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-foreground-muted">
              {warning.examples.map((e) => (
                <li key={e}>{e}</li>
              ))}
              {warning.appointments > warning.examples.length && <li>… e mais {warning.appointments - warning.examples.length}</li>}
            </ul>
            <p className="text-xs text-foreground-muted">
              Marcar o dia <strong className="text-foreground">não cancela</strong> esses agendamentos — eles continuam na agenda. Você precisa remarcar ou
              cancelar cada um. Novos agendamentos ficam bloqueados nesse horário.
            </p>
          </div>
        )}

        {error && <p className="rounded-lg border border-danger/40 bg-danger/10 p-2 text-sm text-danger">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Fechar
          </Button>
          <Button onClick={() => save(Boolean(warning))} disabled={pending || !startDate || (isReminder && !title.trim())}>
            {pending ? "Salvando..." : warning ? "Marcar mesmo assim" : isReminder ? "Salvar compromisso" : `Marcar ${MARK_LABEL[kind].toLowerCase()}`}
          </Button>
        </div>

        <div className="space-y-2 border-t pt-4">
          <p className="text-sm font-medium text-foreground">{isAdmin ? "Dias marcados" : "Seus próximos compromissos"} ({upcoming.length})</p>
          {upcoming.length === 0 && <p className="text-sm text-foreground-muted">Nada marcado daqui pra frente.</p>}
          <ul className="space-y-1.5">
            {upcoming.map((m) => (
              <li key={`${m.id}-${m.date}`} className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="font-medium text-foreground">{brDate(m.date)}</span>{" "}
                    <span className={cn("text-xs", (MARK_COLOR[m.kind as MarkKind] ?? MARK_COLOR.HOLIDAY).text)}>{markReason(m)}</span>
                    {isRecurrence(m.recurrence) && (
                      <span className="inline-flex items-center gap-1 text-xs text-foreground-muted">
                        {" "}
                        · <Repeat className="h-3 w-3" /> {RECURRENCE_LABEL[m.recurrence].toLowerCase()}
                        {m.recurrenceEnd ? ` até ${brDate(m.recurrenceEnd)}` : ""}
                      </span>
                    )}
                    {m.isPrivate && <span className="text-xs text-foreground-muted"> · só você vê</span>}
                    {m.professionalName && <span className="text-xs text-foreground-muted"> · só {m.professionalName}</span>}
                    {m.blocksSlot && <span className="text-xs font-medium text-foreground-muted"> · bloqueia o horário</span>}
                  </span>
                  {(isAdmin || (m.kind === "REMINDER" && m.professionalId !== null && m.professionalId === ownProfessionalId)) && (
                    <button
                      type="button"
                      onClick={() => (isRecurrence(m.recurrence) ? setAskingId(askingId === m.id ? null : m.id) : remove(m.id))}
                      disabled={pending}
                      aria-label={`Remover marcação de ${brDate(m.date)}`}
                      title="Remover"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-danger hover:bg-danger/10 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {askingId === m.id && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
                    <span className="text-xs text-foreground-muted">Apagar:</span>
                    <Button size="sm" variant="outline" onClick={() => remove(m.id, m.date)} disabled={pending}>
                      Só {brDate(m.date)}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => remove(m.id)} disabled={pending} className="text-danger">
                      Todos (a série inteira)
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAskingId(null)} disabled={pending}>
                      Cancelar
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
