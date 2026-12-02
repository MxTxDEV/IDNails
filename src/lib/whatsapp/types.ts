export type WhatsappSendResult = {
  ok: boolean;
  providerMessageId?: string;
  errorMessage?: string;
};

export interface WhatsAppProvider {
  /** Envia uma mensagem de texto livre para um número no formato +55DDNNNNNNNNN. */
  sendMessage(phone: string, message: string): Promise<WhatsappSendResult>;
}

export type AppointmentMessageData = {
  customerName: string;
  date: string;
  time: string;
  professionalName: string;
  services: string[];
  totalPrice: string;
  /** Observação do agendamento (aparece nos lembretes). */
  notes?: string | null;
  /** Só no lembrete: "amanhã" / "hoje" — deixa claro de que dia é o horário. */
  whenLabel?: string;
};
