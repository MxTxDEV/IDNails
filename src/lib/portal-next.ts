/** Telas do portal para onde o login pode levar depois de entrar (lista fechada: nunca aceita endereço de fora). */
const PORTAL_NEXT = ["appointments", "recurring-appointments", "book"] as const;

export function safePortalNext(value: string | null | undefined): (typeof PORTAL_NEXT)[number] | null {
  return PORTAL_NEXT.find((p) => p === value) ?? null;
}
