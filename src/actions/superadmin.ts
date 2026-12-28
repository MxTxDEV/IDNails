"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/require-admin";
import { hashPassword, createImpersonationSession, endImpersonation, getCurrentUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { MERCADO_PAGO_KEYS, PLATFORM_KEYS, getPlatformSecret, setPlatformSecret, setPlatformSetting } from "@/lib/platform-settings";
import { checkAccessToken } from "@/lib/mercado-pago";
import { hashOrderToken, newOrderToken } from "@/lib/plan-orders";
import { getAppBaseUrl } from "@/lib/app-url";
import { actionError, actionSuccess, type ActionResult } from "@/lib/action-helpers";

const createCompanySchema = z.object({
  name: z.string().min(2, "Informe o nome da manicure."),
  slug: z.string().min(2, "Informe um identificador de URL.").regex(/^[a-z0-9-]+$/, "Use apenas letras minúsculas, números e hífen."),
  whatsapp: z.string().optional().or(z.literal("")),
  adminName: z.string().min(2, "Informe o nome do administrador."),
  adminEmail: z.string().email("E-mail inválido."),
  adminPassword: z.string().min(6, "A senha deve ter ao menos 6 caracteres."),
});

/**
 * Cria uma nova empresa (tenant) + seu usuário ADMIN inicial + configurações
 * padrão, tudo em uma única transação: ou tudo é criado, ou nada é. Só o
 * SUPERADMIN pode chamar esta action.
 */
export async function createCompanyAction(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  let newCompanyId: string;
  try {
    const superAdmin = await requireSuperAdmin();
    const data = createCompanySchema.parse({
      name: formData.get("name"),
      slug: formData.get("slug"),
      whatsapp: formData.get("whatsapp"),
      adminName: formData.get("adminName"),
      adminEmail: formData.get("adminEmail"),
      adminPassword: formData.get("adminPassword"),
    });

    const existingSlug = await prisma.company.findUnique({ where: { slug: data.slug } });
    if (existingSlug) return actionError(new Error("Já existe uma empresa com este identificador de URL."));

    const existingEmail = await prisma.user.findUnique({ where: { email: data.adminEmail } });
    if (existingEmail) return actionError(new Error("Já existe um usuário com este e-mail."));

    const passwordHash = await hashPassword(data.adminPassword);

    const company = await prisma.$transaction(async (tx) => {
      const created = await tx.company.create({
        data: {
          name: data.name,
          tradeName: data.name,
          slug: data.slug,
          whatsapp: data.whatsapp || undefined,
          status: "ACTIVE",
        },
      });

      await tx.user.create({
        data: {
          companyId: created.id,
          name: data.adminName,
          email: data.adminEmail,
          passwordHash,
          role: "ADMIN",
        },
      });

      await tx.systemSetting.create({
        data: { companyId: created.id, key: "system_name", value: created.name },
      });

      return created;
    });

    newCompanyId = company.id;

    await logAudit({
      companyId: company.id,
      userId: superAdmin.id,
      action: "company_created",
      entityType: "company",
      entityId: company.id,
      metadata: { name: company.name, slug: company.slug, adminEmail: data.adminEmail },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/superadmin/companies");
  redirect(`/superadmin/companies/${newCompanyId}`);
}

const updateCompanySchema = z.object({
  name: z.string().min(2, "Informe o nome da manicure."),
  whatsapp: z.string().optional().or(z.literal("")),
  email: z.string().email("E-mail inválido.").optional().or(z.literal("")),
  phone: z.string().optional().or(z.literal("")),
});

export async function updateCompanyAction(
  id: string,
  _prev: ActionResult | undefined,
  formData: FormData
): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();
    const data = updateCompanySchema.parse({
      name: formData.get("name"),
      whatsapp: formData.get("whatsapp"),
      email: formData.get("email"),
      phone: formData.get("phone"),
    });

    await prisma.company.update({
      where: { id },
      data: {
        name: data.name,
        tradeName: data.name,
        whatsapp: data.whatsapp || null,
        email: data.email || null,
        phone: data.phone || null,
      },
    });

    await logAudit({
      companyId: id,
      userId: superAdmin.id,
      action: "company_updated",
      entityType: "company",
      entityId: id,
      metadata: { name: data.name },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath(`/superadmin/companies/${id}`);
  revalidatePath("/superadmin/companies");
  return actionSuccess();
}

const STATUS_ACTION_LABEL: Record<"ACTIVE" | "SUSPENDED" | "BLOCKED", string> = {
  ACTIVE: "company_activated",
  SUSPENDED: "company_suspended",
  BLOCKED: "company_blocked",
};

export async function updateCompanyStatusAction(id: string, status: "ACTIVE" | "SUSPENDED" | "BLOCKED") {
  const superAdmin = await requireSuperAdmin();
  await prisma.company.update({ where: { id }, data: { status } });
  await logAudit({
    companyId: id,
    userId: superAdmin.id,
    action: STATUS_ACTION_LABEL[status],
    entityType: "company",
    entityId: id,
  });
  revalidatePath(`/superadmin/companies/${id}`);
  revalidatePath("/superadmin/companies");
}

const createUserSchema = z.object({
  name: z.string().min(2, "Informe o nome."),
  email: z.string().email("E-mail inválido."),
  password: z.string().min(6, "A senha deve ter ao menos 6 caracteres."),
  role: z.enum(["ADMIN", "PROFESSIONAL"]),
});

/** Cria um usuário (ADMIN ou PROFESSIONAL) para uma empresa existente. */
export async function createCompanyUserAction(
  companyId: string,
  _prev: ActionResult | undefined,
  formData: FormData
): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();
    const data = createUserSchema.parse({
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
      role: formData.get("role"),
    });

    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return actionError(new Error("Já existe um usuário com este e-mail."));

    const passwordHash = await hashPassword(data.password);
    const user = await prisma.user.create({
      data: { companyId, name: data.name, email: data.email, passwordHash, role: data.role },
    });

    await logAudit({
      companyId,
      userId: superAdmin.id,
      action: "user_created",
      entityType: "user",
      entityId: user.id,
      metadata: { email: data.email, role: data.role },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath(`/superadmin/companies/${companyId}`);
  revalidatePath("/superadmin/users");
  return actionSuccess();
}

export async function toggleUserActiveAction(userId: string, active: boolean) {
  const superAdmin = await requireSuperAdmin();
  const user = await prisma.user.update({ where: { id: userId }, data: { active } });
  await logAudit({
    companyId: user.companyId,
    userId: superAdmin.id,
    action: active ? "user_activated" : "user_blocked",
    entityType: "user",
    entityId: userId,
  });
  revalidatePath("/superadmin/users");
  if (user.companyId) revalidatePath(`/superadmin/companies/${user.companyId}`);
}

/**
 * SUPERADMIN entra no painel de uma empresa como um dos usuários dela
 * (ADMIN ou PROFESSIONAL), sem nunca aceitar o alvo como um SUPERADMIN — isso
 * elevaria privilégio por engano. A sessão original do SUPERADMIN não é
 * afetada (fica em cookie separado); tudo fica registrado na auditoria.
 */
export async function impersonateUserAction(userId: string) {
  const superAdmin = await requireSuperAdmin();

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target || !target.active || !target.companyId) throw new Error("Usuário não encontrado ou inativo.");
  if (target.role !== "ADMIN" && target.role !== "PROFESSIONAL") throw new Error("Só é possível simular usuários de empresa.");

  await createImpersonationSession(target.id, superAdmin.id);
  await logAudit({
    companyId: target.companyId,
    userId: superAdmin.id,
    action: "impersonation_started",
    entityType: "user",
    entityId: target.id,
    metadata: { targetEmail: target.email, targetRole: target.role },
  });

  redirect("/admin/dashboard");
}

/** Encerra a impersonação ativa e volta para o painel do SUPERADMIN. */
const IMPERSONATION_EXIT_PATHS = ["/superadmin/companies", "/superadmin/dashboard"] as const;

/**
 * Encerra a impersonação e volta ao painel do Super Admin. Sem argumento (o
 * banner do admin passa o FormData do formulário) volta pra lista de empresas;
 * a tela de empresa indisponível pede o dashboard. O destino só é aceito se
 * estiver na lista — nunca um redirecionamento livre.
 */
export async function stopImpersonationAction(destination?: string | FormData) {
  const user = await getCurrentUser();
  if (user?.impersonatedBy) {
    await logAudit({
      companyId: user.companyId,
      userId: user.impersonatedBy.id,
      action: "impersonation_ended",
      entityType: "user",
      entityId: user.id,
    });
  }
  await endImpersonation();
  const target = IMPERSONATION_EXIT_PATHS.find((path) => path === destination) ?? "/superadmin/companies";
  redirect(target);
}

// ---------------------------------------------------------------------------
// Contas SUPERADMIN da plataforma — administradas à parte dos usuários de
// empresa (ver createCompanyUserAction acima). São as contas com mais
// poder do sistema, então toda mutação aqui tem uma proteção extra contra
// autoexclusão de acesso (nunca deixar a plataforma sem nenhum Super Admin
// ativo, nunca deixar alguém se bloquear sem querer).
// ---------------------------------------------------------------------------

const createSuperAdminSchema = z.object({
  name: z.string().min(2, "Informe o nome."),
  email: z.string().email("E-mail inválido."),
  password: z.string().min(6, "A senha deve ter ao menos 6 caracteres."),
});

export async function createSuperAdminAction(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();
    const data = createSuperAdminSchema.parse({
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
    });

    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return actionError(new Error("Já existe um usuário com este e-mail."));

    const passwordHash = await hashPassword(data.password);
    const created = await prisma.user.create({
      data: { name: data.name, email: data.email, passwordHash, role: "SUPERADMIN", companyId: null },
    });

    await logAudit({
      companyId: null,
      userId: superAdmin.id,
      action: "superadmin_created",
      entityType: "user",
      entityId: created.id,
      metadata: { email: data.email },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/superadmin/admins");
  return actionSuccess();
}

const resetSuperAdminPasswordSchema = z.object({
  password: z.string().min(6, "A senha deve ter ao menos 6 caracteres."),
});

/** Redefine a senha de uma conta SUPERADMIN (inclusive a própria) — não exige a senha atual, é uma ação administrativa. */
export async function resetSuperAdminPasswordAction(
  userId: string,
  _prev: ActionResult | undefined,
  formData: FormData
): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();
    const data = resetSuperAdminPasswordSchema.parse({ password: formData.get("password") });

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target || target.role !== "SUPERADMIN") return actionError(new Error("Super Admin não encontrado."));

    const passwordHash = await hashPassword(data.password);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });

    await logAudit({
      companyId: null,
      userId: superAdmin.id,
      action: "superadmin_password_reset",
      entityType: "user",
      entityId: userId,
      metadata: { targetEmail: target.email, self: userId === superAdmin.id },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/superadmin/admins");
  return actionSuccess();
}

/**
 * Bloqueia/ativa o login de uma conta SUPERADMIN. Duas proteções contra
 * ficar sem acesso à plataforma: ninguém pode bloquear a própria conta, e
 * o último Super Admin ativo não pode ser bloqueado por ninguém.
 */
export async function toggleSuperAdminActiveAction(userId: string, active: boolean): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();

    if (!active && userId === superAdmin.id) {
      return actionError(new Error("Você não pode bloquear sua própria conta."));
    }

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target || target.role !== "SUPERADMIN") return actionError(new Error("Super Admin não encontrado."));

    if (!active) {
      const activeCount = await prisma.user.count({ where: { role: "SUPERADMIN", active: true } });
      if (activeCount <= 1) return actionError(new Error("Não é possível bloquear o último Super Admin ativo da plataforma."));
    }

    await prisma.user.update({ where: { id: userId }, data: { active } });
    await logAudit({
      companyId: null,
      userId: superAdmin.id,
      action: active ? "superadmin_activated" : "superadmin_blocked",
      entityType: "user",
      entityId: userId,
      metadata: { targetEmail: target.email },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/superadmin/admins");
  return actionSuccess();
}

/**
 * Exclui uma empresa e, em cascata (via FK no banco), tudo que pertence a
 * ela — usuários ADMIN/PROFESSIONAL, clientes, agendamentos, serviços, produtos,
 * vendas/PDV, financeiro, metas, notificações e mensagens de WhatsApp.
 * Irreversível. O log de auditoria sobrevive (companyId fica nulo, ver
 * schema.prisma) — por isso é gravado antes do delete, com o nome/slug no
 * metadata pra continuar legível depois que a empresa não existir mais.
 */
export async function deleteCompanyAction(companyId: string, slugConfirmation: string): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) return actionError(new Error("Empresa não encontrada."));
    if (slugConfirmation !== company.slug) {
      return actionError(new Error("Identificador digitado não confere. Exclusão cancelada."));
    }

    await logAudit({
      companyId: company.id,
      userId: superAdmin.id,
      action: "company_deleted",
      entityType: "company",
      entityId: company.id,
      metadata: { name: company.name, slug: company.slug },
    });

    await prisma.company.delete({ where: { id: companyId } });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/superadmin/companies");
  redirect("/superadmin/companies");
}

// ---------------------------------------------------------------------------
// Integração de WhatsApp (global da plataforma)
// ---------------------------------------------------------------------------

const whatsappIntegrationSchema = z.object({
  apiUrl: z.string().trim().url("Informe uma URL válida (ex: https://evolution.seudominio.com).").refine((v) => /^https?:\/\//.test(v), "A URL deve começar com http:// ou https://."),
  // Em branco = manter a chave já salva.
  apiKey: z.string().trim().optional(),
});

/** Salva a URL e a chave do servidor Evolution API usado por todas as empresas. A chave é gravada cifrada. */
export async function saveWhatsappIntegrationAction(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();
    const data = whatsappIntegrationSchema.parse({ apiUrl: formData.get("apiUrl"), apiKey: formData.get("apiKey") ?? "" });

    const hasKey = !!(await getPlatformSecret(PLATFORM_KEYS.evolutionApiKey));
    if (!data.apiKey && !hasKey) return actionError(new Error("Informe a chave de API."));

    await setPlatformSetting(PLATFORM_KEYS.evolutionApiUrl, data.apiUrl);
    if (data.apiKey) await setPlatformSecret(PLATFORM_KEYS.evolutionApiKey, data.apiKey);

    await logAudit({
      companyId: null,
      userId: superAdmin.id,
      action: "whatsapp_integration_saved",
      entityType: "platform_setting",
      entityId: PLATFORM_KEYS.evolutionApiUrl,
      metadata: { apiUrl: data.apiUrl, apiKeyChanged: !!data.apiKey },
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/superadmin/whatsapp");
  revalidatePath("/admin/whatsapp");
  return actionSuccess();
}

/** Remove a integração: volta ao modo mock (mensagens só simuladas e registradas). */
export async function removeWhatsappIntegrationAction(): Promise<ActionResult> {
  try {
    const superAdmin = await requireSuperAdmin();
    await setPlatformSetting(PLATFORM_KEYS.evolutionApiUrl, null);
    await setPlatformSecret(PLATFORM_KEYS.evolutionApiKey, null);
    await logAudit({
      companyId: null,
      userId: superAdmin.id,
      action: "whatsapp_integration_removed",
      entityType: "platform_setting",
      entityId: PLATFORM_KEYS.evolutionApiUrl,
    });
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/superadmin/whatsapp");
  revalidatePath("/admin/whatsapp");
  return actionSuccess();
}

const mercadoPagoSchema = z.object({
  // Em branco = manter o que já está salvo.
  accessToken: z.string().trim(),
  webhookSecret: z.string().trim(),
});

/** Conecta o Mercado Pago às vendas do site. O token só é salvo se o Mercado Pago o aceitar. */
export async function saveMercadoPagoAction(_prev: ActionResult<{ account: string }> | undefined, formData: FormData): Promise<ActionResult<{ account: string }>> {
  try {
    const superAdmin = await requireSuperAdmin();
    const data = mercadoPagoSchema.parse({ accessToken: formData.get("accessToken") ?? "", webhookSecret: formData.get("webhookSecret") ?? "" });
    const token = data.accessToken || (await getPlatformSecret(MERCADO_PAGO_KEYS.accessToken));
    if (!token) return actionError(new Error("Cole o Access Token do Mercado Pago."));

    const account = await checkAccessToken(token);
    if (data.accessToken) await setPlatformSecret(MERCADO_PAGO_KEYS.accessToken, data.accessToken);
    if (data.webhookSecret) await setPlatformSecret(MERCADO_PAGO_KEYS.webhookSecret, data.webhookSecret);
    await logAudit({
      companyId: null,
      userId: superAdmin.id,
      action: "mercado_pago_saved",
      entityType: "platform_setting",
      entityId: MERCADO_PAGO_KEYS.accessToken,
      metadata: { account, accessTokenChanged: !!data.accessToken, webhookSecretChanged: !!data.webhookSecret },
    });
    revalidatePath("/superadmin/vendas");
    return actionSuccess({ account });
  } catch (error) {
    return actionError(error);
  }
}

/** Gera um link novo de acesso para quem pagou e perdeu a página. O link anterior deixa de valer. */
export async function renewOrderLinkAction(orderId: string): Promise<ActionResult<{ url: string }>> {
  try {
    const superAdmin = await requireSuperAdmin();
    const token = newOrderToken();
    const updated = await prisma.planOrder.updateMany({ where: { id: orderId, accessUsedAt: null }, data: { tokenHash: hashOrderToken(token) } });
    if (updated.count === 0) return actionError(new Error("Este acesso já foi usado. Se for preciso, redefina a senha em Usuários."));
    await logAudit({ companyId: null, userId: superAdmin.id, action: "plan_order_link_renewed", entityType: "plan_order", entityId: orderId });
    return actionSuccess({ url: `${(await getAppBaseUrl()) ?? ""}/checkout/pedido/${token}` });
  } catch (error) {
    return actionError(error);
  }
}
