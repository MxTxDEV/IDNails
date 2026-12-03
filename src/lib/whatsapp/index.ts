import "server-only";
import { prisma } from "@/lib/prisma";
import { MockWhatsAppProvider } from "./mock-provider";
import { EvolutionApiWhatsAppProvider } from "./evolution-provider";
import { getEvolutionConfig, getEvolutionConnectionState, getEvolutionConnectedNumber } from "./evolution-client";
import type { WhatsAppProvider, AppointmentMessageData, WhatsappSendResult } from "./types";
import { renderTemplate, pickRule, ensureObservation, fixConfirmLinkMisuse, type AutomationKind } from "./automation-defs";
import { firstName } from "@/lib/utils";
import { automationsOfKind, companyDisplayName, getCustomerSegments, templateOf } from "./automations";
import { bookingLinkVar, withBookingFooter } from "./message-settings";
import {
  appointmentVars,
  cancellationVars,
  thanksVars,
  waitlistVars,
  recurringApprovedVars,
  recurringRejectedVars,
  recurringCancelledVars,
  recurringBookedVars,
  morningVars,
  appointmentConfirmationTemplate,
  appointmentCancellationTemplate,
  appointmentReminderTemplate,
  newAppointmentInternalTemplate,
  otpTemplate,
  serviceThanksTemplate,
  waitlistSlotOfferedTemplate,
  recurringRequestInternalTemplate,
  type Vars,
} from "./templates";
import { monthlyVars, type MonthlyMessageData } from "@/lib/recurrence-notice";

export {
  appointmentCancellationTemplate,
  appointmentConfirmationTemplate,
  appointmentReminderTemplate,
  newAppointmentInternalTemplate,
  serviceThanksTemplate,
  waitlistSlotOfferedTemplate,
};
export type { AppointmentMessageData };

/** O mock não varia por empresa — um único provedor compartilhado serve. */
let cachedMockProvider: WhatsAppProvider | null = null;

/**
 * Fábrica do provedor de WhatsApp: Evolution API quando a integração foi configurada pelo SUPERADMIN
 * (/superadmin/whatsapp); caso contrário o mock, que só registra a mensagem.
 */
async function getProvider(companyId: string): Promise<WhatsAppProvider> {
  const config = await getEvolutionConfig(companyId);
  if (config) return new EvolutionApiWhatsAppProvider(config.apiUrl, config.apiKey, config.instanceName);

  if (!cachedMockProvider) {
    if (process.env.NODE_ENV === "production") {
      // Alto-falante no log do servidor: cair pro mock em produção significa
      // que nenhuma mensagem real (nem código de login) chega ao cliente —
      // precisa ser corrigido configurando a integração em /superadmin/whatsapp.
      console.error(
        "[WhatsApp] ATENÇÃO: integração do WhatsApp não configurada em produção — usando o modo MOCK. Mensagens reais (incluindo códigos de login de clientes) não serão entregues."
      );
    }
    cachedMockProvider = new MockWhatsAppProvider();
  }
  return cachedMockProvider;
}

export type WhatsappStatus = {
  /** Provedor configurado: "evolution" quando a plataforma tem URL e chave salvas, senão "mock". */
  configuredKind: "mock" | "evolution";
  /** Provedor efetivamente em uso. */
  mode: "mock" | "evolution";
  connected: boolean;
  /** Número de WhatsApp realmente conectado à instância (só quando `connected` é true). */
  connectedNumber?: string;
};

export async function whatsappConnectionStatus(companyId: string): Promise<WhatsappStatus> {
  const config = await getEvolutionConfig(companyId);
  if (!config) return { configuredKind: "mock", mode: "mock", connected: false };

  const state = await getEvolutionConnectionState(config);
  const connected = state === "open";
  const connectedNumber = connected ? await getEvolutionConnectedNumber(config) : null;
  return { configuredKind: "evolution", mode: "evolution", connected, connectedNumber: connectedNumber ?? undefined };
}

/**
 * Envia uma mensagem de WhatsApp e persiste o registro em `whatsapp_messages`,
 * independentemente do provedor configurado. Todo envio (sucesso ou falha)
 * fica registrado para auditoria na tela de configurações.
 */
export async function sendWhatsapp(params: {
  companyId: string;
  phone: string;
  message: string;
  customerId?: string;
  /**
   * Texto alternativo persistido em `whatsapp_messages` no lugar de `message`.
   * Usado para não guardar segredos (ex: código OTP) em texto puro num log
   * que ADMIN e PROFESSIONAL da empresa podem ler em /admin/whatsapp — a mensagem
   * real (com `message`) ainda é enviada normalmente ao cliente.
   */
  logMessage?: string;
}) {
  const provider = await getProvider(params.companyId);
  const result = await provider.sendMessage(params.phone, params.message);

  await prisma.whatsappMessage.create({
    data: {
      companyId: params.companyId,
      customerId: params.customerId,
      phone: params.phone,
      message: params.logMessage ?? params.message,
      direction: "OUTBOUND",
      status: result.ok ? "SENT" : "FAILED",
      providerMessageId: result.providerMessageId,
      errorMessage: result.errorMessage,
    },
  });

  return result;
}

/**
 * Número da esmalteria para alertas internos. Prioriza a configuração
 * própria da empresa (SystemSetting "shop_whatsapp"); em seguida o número
 * realmente conectado na instância do Evolution API (o que foi pareado
 * escaneando o QR code em /admin/whatsapp) — nunca um valor fixo no código.
 */
async function studioNumber(companyId: string): Promise<string | null> {
  const setting = await prisma.systemSetting.findUnique({
    where: { companyId_key: { companyId, key: "shop_whatsapp" } },
  });
  if (setting?.value) return setting.value;

  const config = await getEvolutionConfig(companyId);
  if (config) {
    const connectedNumber = await getEvolutionConnectedNumber(config);
    if (connectedNumber) return connectedNumber;
  }

  return null;
}

/** Resultado de um envio automático: `skipped` = a regra está desligada ou não vale para este tipo de cliente. */
export type AutomatedSendResult = WhatsappSendResult & { skipped?: boolean };

/**
 * Envia uma mensagem automática respeitando a configuração da empresa (tela WhatsApp > Mensagens
 * automáticas): escolhe a regra ligada que vale para o tipo deste cliente, usa o texto editado (ou o
 * padrão) e preenche os campos. Sem regra aplicável, não envia nada (`skipped`).
 */
export async function sendAutomated(params: {
  companyId: string;
  kind: AutomationKind;
  phone: string;
  customerId: string;
  vars: Vars;
}): Promise<AutomatedSendResult> {
  const rules = await automationsOfKind(params.companyId, params.kind);
  const needsSegments = rules.some((rule) => rule.audience !== "ALL");
  const segments = needsSegments
    ? await getCustomerSegments(params.companyId, params.customerId)
    : { recurring: false, hasCompleted: false };
  const rule = pickRule(rules, segments);
  if (!rule) return { ok: true, skipped: true };
  return sendWithRule({ ...params, rule });
}

/** Envia usando uma regra JÁ escolhida (os lembretes agendados escolhem a regra por conta própria). */
export async function sendWithRule(params: {
  companyId: string;
  rule: Parameters<typeof templateOf>[0];
  phone: string;
  customerId: string;
  vars: Vars;
}): Promise<WhatsappSendResult> {
  const companyName = params.vars.esmalteria ?? (await companyDisplayName(params.companyId));
  const template = fixConfirmLinkMisuse(templateOf(params.rule), {
    confirmacao: params.vars.confirmacao !== undefined,
    confirmacoes: params.vars.confirmacoes !== undefined,
  });
  let filled = renderTemplate(template, {
    ...params.vars,
    // As mensagens automáticas chamam o cliente só pelo primeiro nome.
    ...(params.vars.nome !== undefined ? { nome: firstName(String(params.vars.nome)) } : {}),
    esmalteria: companyName,
    link_agendamento: await bookingLinkVar(params.companyId),
  });
  // Lembrete antes do horário: a observação do agendamento sempre vai (mesmo em texto personalizado sem o campo).
  if (params.rule.kind === "REMINDER_BEFORE") filled = ensureObservation(filled, template, params.vars.observacao);
  // Link de divulgação ao fim de toda mensagem automática (a menos que a esmalteria desligue o rodapé).
  const message = await withBookingFooter(params.companyId, filled, template);
  return sendWhatsapp({ companyId: params.companyId, phone: params.phone, customerId: params.customerId, message });
}

export async function sendAppointmentConfirmation(companyId: string, phone: string, customerId: string, data: AppointmentMessageData) {
  return sendAutomated({ companyId, kind: "CONFIRMATION", phone, customerId, vars: appointmentVars(data) });
}

export async function sendServiceThanks(
  companyId: string,
  phone: string,
  customerId: string,
  data: { customerName: string; companyName: string; reviewUrl?: string }
) {
  return sendAutomated({ companyId, kind: "THANKS", phone, customerId, vars: thanksVars(data) });
}

export async function sendAppointmentCancellation(
  companyId: string,
  phone: string,
  customerId: string,
  data: Pick<AppointmentMessageData, "customerName" | "date" | "time">
) {
  return sendAutomated({ companyId, kind: "CANCELLATION", phone, customerId, vars: cancellationVars(data) });
}

/** Avisa o cliente que uma vaga da lista de espera ficou disponível (HOLD ativo, com prazo pra confirmar). */
export async function sendWaitlistSlotOffer(
  companyId: string,
  phone: string,
  customerId: string,
  data: { customerName: string; serviceName: string; professionalName: string; date: string; time: string; confirmByTime: string }
) {
  return sendAutomated({ companyId, kind: "WAITLIST_OFFER", phone, customerId, vars: waitlistVars(data) });
}

export async function sendRecurringApproved(
  companyId: string,
  phone: string,
  customerId: string,
  data: { customerName: string; serviceName: string; professionalName: string; frequencyLabel: string; confirmedCount: number; conflictCount: number }
) {
  return sendAutomated({ companyId, kind: "RECURRING_APPROVED", phone, customerId, vars: recurringApprovedVars(data) });
}

/** A esmalteria cancelou a recorrência: UMA mensagem (não uma por horário desmarcado). */
export async function sendRecurringCancelled(
  companyId: string,
  phone: string,
  customerId: string,
  data: { customerName: string; serviceName: string; professionalName: string; cancelledCount: number }
) {
  return sendAutomated({ companyId, kind: "RECURRING_CANCELLED", phone, customerId, vars: recurringCancelledVars(data) });
}

export async function sendRecurringRejected(
  companyId: string,
  phone: string,
  customerId: string,
  data: { customerName: string; serviceName: string; reason?: string }
) {
  return sendAutomated({ companyId, kind: "RECURRING_REJECTED", phone, customerId, vars: recurringRejectedVars(data) });
}

/** Tempo real: o cliente acabou de pedir um horário pelo link — avisa que recebemos e que aguarda confirmação. */
export async function sendAppointmentRequestReceived(
  companyId: string,
  phone: string,
  customerId: string,
  data: AppointmentMessageData & { companyName: string }
) {
  return sendAutomated({ companyId, kind: "REQUEST_RECEIVED", phone, customerId, vars: appointmentVars(data) });
}

/** Tempo real: a esmalteria marcou um horário avulso pro cliente. */
export async function sendAppointmentScheduledByShop(
  companyId: string,
  phone: string,
  customerId: string,
  data: AppointmentMessageData & { companyName: string; confirmUrl?: string | null }
) {
  return sendAutomated({ companyId, kind: "BOOKED_BY_SHOP", phone, customerId, vars: appointmentVars(data) });
}

/** Tempo real: a esmalteria marcou o horário e a recorrência do cliente de uma vez. */
export async function sendRecurringScheduledByShop(
  companyId: string,
  phone: string,
  customerId: string,
  data: Parameters<typeof recurringBookedVars>[0]
) {
  return sendAutomated({ companyId, kind: "RECURRING_BOOKED_BY_SHOP", phone, customerId, vars: recurringBookedVars(data) });
}

/** Lembrete "é hoje" (manhã do dia). */
export async function sendMorningReminder(companyId: string, phone: string, customerId: string, data: Parameters<typeof morningVars>[0]) {
  return sendAutomated({ companyId, kind: "REMINDER_MORNING", phone, customerId, vars: morningVars(data) });
}

/** Resumo mensal: os horários do cliente no mês. */
export async function sendMonthlyRecurrenceNotice(companyId: string, phone: string, customerId: string, data: MonthlyMessageData) {
  return sendAutomated({ companyId, kind: "MONTHLY_SUMMARY", phone, customerId, vars: monthlyVars(data) });
}

/** Notifica o WhatsApp da esmalteria sobre um novo agendamento recebido. */
export async function sendNewAppointmentAlertToShop(companyId: string, data: AppointmentMessageData & { status?: string }) {
  const phone = await studioNumber(companyId);
  if (!phone) {
    console.warn(
      "[WhatsApp] Número da esmalteria indisponível (instância não conectada e número da empresa não definido) — alerta não enviado."
    );
    return { ok: false as const, errorMessage: "Número da esmalteria não configurado nem conectado." };
  }
  return sendWhatsapp({ companyId, phone, message: newAppointmentInternalTemplate(data) });
}

/** Notifica o WhatsApp da esmalteria sobre uma nova solicitação de recorrência aguardando análise. */
export async function sendRecurringRequestAlertToShop(
  companyId: string,
  data: { customerName: string; serviceName: string; professionalName: string; time: string; frequencyLabel: string; startDate: string; occurrencesLabel: string }
) {
  const phone = await studioNumber(companyId);
  if (!phone) {
    console.warn("[WhatsApp] Número da esmalteria indisponível — alerta de recorrência não enviado.");
    return { ok: false as const, errorMessage: "Número da esmalteria não configurado nem conectado." };
  }
  return sendWhatsapp({ companyId, phone, message: recurringRequestInternalTemplate(data) });
}

export async function sendCustomerOtp(companyId: string, phone: string, customerId: string, code: string, companyName: string) {
  return sendWhatsapp({
    companyId,
    phone,
    customerId,
    message: otpTemplate(code, companyName),
    logMessage: otpTemplate("••••••", companyName),
  });
}
