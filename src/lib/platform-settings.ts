import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * Configurações GLOBAIS da plataforma, guardadas no banco (tabela `system_settings` com
 * `companyId` nulo) e editadas pelo SUPERADMIN no painel — em vez de variáveis de ambiente.
 *
 * Valores sensíveis (ex.: chave de API) são gravados cifrados com AES-256-GCM, usando uma
 * chave derivada do AUTH_SECRET, para não ficarem legíveis num dump do banco.
 */

export const PLATFORM_KEYS = {
  evolutionApiUrl: "whatsapp_evolution_api_url",
  evolutionApiKey: "whatsapp_evolution_api_key",
} as const;

/** Mercado Pago (vendas do site): as duas ficam cifradas. Ver src/lib/mercado-pago.ts. */
export const MERCADO_PAGO_KEYS = {
  accessToken: "mercado_pago_access_token",
  webhookSecret: "mercado_pago_webhook_secret",
} as const;

const ENCRYPTED_PREFIX = "enc:v1:";

function encryptionKey(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET não configurado");
  return createHash("sha256").update(`idnails-platform-settings:${secret}`).digest();
}

function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${ENCRYPTED_PREFIX}${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")}`;
}

function decrypt(stored: string): string | null {
  if (!stored.startsWith(ENCRYPTED_PREFIX)) return null;
  try {
    const raw = Buffer.from(stored.slice(ENCRYPTED_PREFIX.length), "base64");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    // AUTH_SECRET trocado ou valor corrompido: trata como "não configurado".
    return null;
  }
}

async function readRaw(key: string): Promise<string | null> {
  const row = await prisma.systemSetting.findFirst({ where: { companyId: null, key }, select: { value: true } });
  return row?.value ?? null;
}

async function writeRaw(key: string, value: string | null): Promise<void> {
  // companyId nulo não funciona em upsert por chave composta (NULL é sempre distinto no Postgres).
  const existing = await prisma.systemSetting.findFirst({ where: { companyId: null, key }, select: { id: true } });
  if (value === null) {
    if (existing) await prisma.systemSetting.delete({ where: { id: existing.id } });
    return;
  }
  if (existing) await prisma.systemSetting.update({ where: { id: existing.id }, data: { value } });
  else await prisma.systemSetting.create({ data: { companyId: null, key, value } });
}

export async function getPlatformSetting(key: string): Promise<string | null> {
  const value = await readRaw(key);
  return value?.trim() ? value : null;
}

export async function setPlatformSetting(key: string, value: string | null): Promise<void> {
  await writeRaw(key, value?.trim() ? value.trim() : null);
}

export async function getPlatformSecret(key: string): Promise<string | null> {
  const stored = await readRaw(key);
  return stored ? decrypt(stored) : null;
}

export async function setPlatformSecret(key: string, value: string | null): Promise<void> {
  await writeRaw(key, value?.trim() ? encrypt(value.trim()) : null);
}
