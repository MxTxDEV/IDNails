import type { AppointmentMessageData } from "./types";
import { formatNoticeDate, monthlyVars, type MonthlyMessageData } from "@/lib/recurrence-notice";
import { KIND_DEFS, renderTemplate, whenLabel, type AutomationKind } from "./automation-defs";

/**
 * Montagem dos valores (`{nome}`, `{data}`…) de cada mensagem automática e as funções que geram o
 * TEXTO PADRÃO. O texto que a esmalteria edita na tela fica no banco (WhatsappAutomation.template) e
 * é renderizado com os MESMOS valores — ver src/lib/whatsapp/automations.ts.
 */

export type Vars = Record<string, string | number | undefined>;

const servicesList = (services: string[]) => services.map((s) => `• ${s}`).join("\n");

/** Renderiza o texto padrão de um tipo (usado como base e nos testes). */
export const renderDefault = (kind: AutomationKind, vars: Vars) => renderTemplate(KIND_DEFS[kind].defaultTemplate, vars);

// ---- valores por tipo de mensagem --------------------------------------------------------------

/** Observação numa linha só ("manicure da filha\nAna" → "manicure da filha Ana"); vazio se não houver. */
const oneLineNote = (notes: string | null | undefined) => (notes ?? "").replace(/\s+/g, " ").trim();

export function appointmentVars(d: AppointmentMessageData & { companyName?: string; when?: string; confirmUrl?: string | null }): Vars {
  const note = oneLineNote(d.notes);
  return {
    observacao: note ? `📝 Observação: ${note}` : "",
    link: d.confirmUrl ?? "",
    confirmacao: d.confirmUrl ? `✅ Confirme seu horário com um toque:\n${d.confirmUrl}` : "",
    nome: d.customerName,
    esmalteria: d.companyName,
    data: d.date,
    hora: d.time,
    profissional: d.professionalName,
    servicos: servicesList(d.services),
    total: d.totalPrice,
    quando: d.when,
  };
}

export function cancellationVars(d: Pick<AppointmentMessageData, "customerName" | "date" | "time"> & { companyName?: string }): Vars {
  return { nome: d.customerName, esmalteria: d.companyName, data: d.date, hora: d.time };
}

export function thanksVars(d: { customerName: string; companyName: string; reviewUrl?: string }): Vars {
  return {
    nome: d.customerName,
    esmalteria: d.companyName,
    avaliacao: d.reviewUrl
      ? `Podemos contar com sua avaliação? Isso nos ajuda muito a melhorar:\n${d.reviewUrl}`
      : "Se puder, conte pra gente o que achou do atendimento — sua opinião é muito importante!",
  };
}

export function waitlistVars(d: {
  customerName: string;
  companyName?: string;
  serviceName: string;
  professionalName: string;
  date: string;
  time: string;
  confirmByTime: string;
}): Vars {
  return { nome: d.customerName, esmalteria: d.companyName, servico: d.serviceName, profissional: d.professionalName, data: d.date, hora: d.time, prazo: d.confirmByTime };
}

export function recurringApprovedVars(d: {
  customerName: string;
  companyName?: string;
  serviceName: string;
  professionalName: string;
  frequencyLabel: string;
  confirmedCount: number;
  conflictCount: number;
}): Vars {
  return {
    nome: d.customerName,
    esmalteria: d.companyName,
    servico: d.serviceName,
    profissional: d.professionalName,
    frequencia: d.frequencyLabel,
    reservados: d.confirmedCount,
    observacao:
      d.conflictCount > 0
        ? `${d.conflictCount} data(s) ficaram indisponíveis e entraram na lista de espera — avisamos assim que surgir uma vaga.`
        : "",
  };
}

export function recurringRejectedVars(d: { customerName: string; companyName?: string; serviceName: string; reason?: string }): Vars {
  return { nome: d.customerName, esmalteria: d.companyName, servico: d.serviceName, motivo: d.reason ? `Motivo: ${d.reason}` : "" };
}

export function recurringCancelledVars(d: { customerName: string; companyName?: string; serviceName: string; professionalName: string; cancelledCount: number }): Vars {
  return {
    nome: d.customerName,
    esmalteria: d.companyName,
    servico: d.serviceName,
    profissional: d.professionalName,
    desmarcados: d.cancelledCount === 0 ? "" : d.cancelledCount === 1 ? "O próximo horário dela foi desmarcado." : `Os ${d.cancelledCount} próximos horários dela foram desmarcados.`,
  };
}

export function recurringBookedVars(d: {
  customerName: string;
  companyName: string;
  serviceName: string;
  professionalName: string;
  frequencyLabel: string;
  dates: Date[];
  moreCount: number;
  conflictCount: number;
}): Vars {
  const list = d.dates.map((date) => `• ${formatNoticeDate(date)}`).join("\n");
  return {
    nome: d.customerName,
    esmalteria: d.companyName,
    servico: d.serviceName,
    profissional: d.professionalName,
    frequencia: d.frequencyLabel,
    datas: d.moreCount > 0 ? `${list}\n… e mais ${d.moreCount} data(s).` : list,
    observacao: d.conflictCount > 0 ? `${d.conflictCount} data(s) não tinham vaga e vamos combinar com você.` : "",
  };
}

export function morningVars(d: {
  customerName: string;
  companyName: string;
  items: { time: string; professionalName: string; services: string[]; confirmUrl?: string | null; notes?: string | null }[];
}): Vars {
  const withLink = d.items.filter((i) => i.confirmUrl);
  // Um horário: frase + link. Vários: um link por horário, identificado pela hora.
  const confirmacoes =
    withLink.length === 0
      ? ""
      : d.items.length === 1
        ? `✅ Confirme seu horário com um toque:\n${withLink[0].confirmUrl}`
        : `✅ Confirme cada horário com um toque:\n${withLink.map((i) => `⏰ ${i.time} → ${i.confirmUrl}`).join("\n")}`;
  return {
    confirmacoes,
    nome: d.customerName,
    esmalteria: d.companyName,
    chamada: d.items.length > 1 ? "Você tem horários marcados hoje" : "Você tem um horário marcado hoje",
    horarios: d.items
      .map((i) => {
        const note = oneLineNote(i.notes);
        return `⏰ ${i.time} — ${i.services.join(", ")} com ${i.professionalName}${note ? `\n📝 Observação: ${note}` : ""}`;
      })
      .join("\n"),
  };
}

export { whenLabel };

// ---- textos padrão (mantidos como funções: testes e quem não usa a regra da empresa) -------------

export const appointmentConfirmationTemplate = (d: AppointmentMessageData & { companyName?: string }) =>
  renderDefault("CONFIRMATION", appointmentVars(d));
export const appointmentReminderTemplate = (d: AppointmentMessageData & { companyName?: string; when?: string }) =>
  renderDefault("REMINDER_BEFORE", appointmentVars(d));
export const appointmentCancellationTemplate = (d: Pick<AppointmentMessageData, "customerName" | "date" | "time">) =>
  renderDefault("CANCELLATION", cancellationVars(d));
export const serviceThanksTemplate = (d: { customerName: string; companyName: string; reviewUrl?: string }) =>
  renderDefault("THANKS", thanksVars(d));
export const waitlistSlotOfferedTemplate = (d: Parameters<typeof waitlistVars>[0]) => renderDefault("WAITLIST_OFFER", waitlistVars(d));
export const recurringApprovedTemplate = (d: Parameters<typeof recurringApprovedVars>[0]) =>
  renderDefault("RECURRING_APPROVED", recurringApprovedVars(d));
export const recurringRejectedTemplate = (d: Parameters<typeof recurringRejectedVars>[0]) =>
  renderDefault("RECURRING_REJECTED", recurringRejectedVars(d));
export const appointmentRequestReceivedTemplate = (d: AppointmentMessageData & { companyName?: string }) =>
  renderDefault("REQUEST_RECEIVED", appointmentVars(d));
export const appointmentScheduledByShopTemplate = (d: AppointmentMessageData & { companyName: string }) =>
  renderDefault("BOOKED_BY_SHOP", appointmentVars(d));
export const recurringScheduledByShopTemplate = (d: Parameters<typeof recurringBookedVars>[0]) =>
  renderDefault("RECURRING_BOOKED_BY_SHOP", recurringBookedVars(d));
export const morningReminderTemplate = (d: Parameters<typeof morningVars>[0]) => renderDefault("REMINDER_MORNING", morningVars(d));

export const monthlyRecurrenceMessage = (d: MonthlyMessageData) => renderDefault("MONTHLY_SUMMARY", monthlyVars(d));

// ---- mensagens de sistema (não editáveis) -------------------------------------------------------

export function newAppointmentInternalTemplate(d: AppointmentMessageData & { status?: string }) {
  return `🔔 NOVO AGENDAMENTO

Cliente: ${d.customerName}

Profissional: ${d.professionalName}

Data: ${d.date}

Horário: ${d.time}

Serviços:
${servicesList(d.services)}

Valor: R$ ${d.totalPrice}

Status: ${d.status ?? "Aguardando confirmação"}`;
}

export function recurringRequestInternalTemplate(d: {
  customerName: string;
  serviceName: string;
  professionalName: string;
  time: string;
  frequencyLabel: string;
  startDate: string;
  occurrencesLabel: string;
}) {
  return `🔁 NOVA SOLICITAÇÃO DE RECORRÊNCIA

Cliente: ${d.customerName}

Serviço: ${d.serviceName}

Profissional: ${d.professionalName}

Horário: ${d.time}

Frequência: ${d.frequencyLabel}

Início: ${d.startDate}

${d.occurrencesLabel}

Acesse o painel para analisar.`;
}

export function otpTemplate(code: string, companyName: string) {
  return `Seu código de acesso ${companyName} é: ${code}

Válido por 10 minutos. Não compartilhe este código.`;
}
