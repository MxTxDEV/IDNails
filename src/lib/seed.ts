import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateSeedPassword } from "@/lib/seed-credentials";

const SUPERADMIN_EMAIL = "italoplaylist@gmail.com";
/**
 * Hash bcrypt (custo 12) da senha inicial do SUPERADMIN — nunca a senha em texto puro.
 * Troque a senha pelo painel depois do primeiro acesso: a conta só é criada quando
 * não existe, então uma senha alterada nunca é sobrescrita.
 */
const SUPERADMIN_PASSWORD_HASH = "$2b$12$gkrUEhZRg7gJs0ryaV1cLuR1oTMcvmuwSBiBoUwSrFLtLZMUwf13G";

/** True para o erro do Prisma de violação de constraint única (P2002) — usado para tolerar corrida entre requisições concorrentes tentando criar o mesmo registro de seed. */
function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Cria o usuário SUPERADMIN da plataforma (idempotente). companyId sempre
 * nulo. Roda sozinho quando o servidor sobe (ver src/instrumentation.ts) e
 * também pelo script `db:seed`. Retorna `created: true` só na chamada que de
 * fato criou a conta; uma conta já existente nunca é alterada.
 */
export async function ensureSuperAdmin(): Promise<{ email: string; created: boolean }> {
  const existing = await prisma.user.findUnique({ where: { email: SUPERADMIN_EMAIL } });
  if (existing) return { email: SUPERADMIN_EMAIL, created: false };

  try {
    await prisma.user.create({
      data: {
        name: "Super Admin",
        email: SUPERADMIN_EMAIL,
        passwordHash: SUPERADMIN_PASSWORD_HASH,
        role: "SUPERADMIN",
        companyId: null,
      },
    });
  } catch (error) {
    // Duas execuções concorrentes podem passar no findUnique acima ao mesmo
    // tempo e tentar criar juntas — a segunda esbarra na constraint única de
    // e-mail. Não é um erro real: o registro já existe.
    if (isUniqueConstraintError(error)) return { email: SUPERADMIN_EMAIL, created: false };
    throw error;
  }
  return { email: SUPERADMIN_EMAIL, created: true };
}

/**
 * Popula os dados iniciais do sistema (idempotente via upsert): o SUPERADMIN
 * da plataforma e a empresa de demonstração "IDNails Demo" (admin,
 * profissionais Camila e Juliana, horários de trabalho e catálogo de serviços).
 * Usado pelo script `db:seed`.
 *
 * As senhas das contas da empresa demo são geradas aleatoriamente — só
 * retornadas em texto puro quando as contas são criadas nesta chamada
 * (upsert com `update: {}` nunca altera uma senha já existente).
 */
export async function runSeed() {
  const superAdmin = await ensureSuperAdmin();

  const company = await prisma.company.upsert({
    where: { slug: "idnails-demo" },
    update: {},
    create: {
      id: "company_default",
      name: "IDNails Demo",
      tradeName: "IDNails Demo",
      slug: "idnails-demo",
      whatsapp: "+5500000000000",
      logoUrl: "/logo-idnails-light.png",
    },
  });

  const companyAdminEmail = "demo@nailpro.com";
  const adminExisted = !!(await prisma.user.findUnique({ where: { email: companyAdminEmail }, select: { id: true } }));
  const companyPassword = generateSeedPassword();
  const passwordHash = await bcrypt.hash(companyPassword, 12);

  const admin = await prisma.user.upsert({
    where: { email: companyAdminEmail },
    update: {},
    create: {
      companyId: company.id,
      name: "Administrador",
      email: companyAdminEmail,
      passwordHash,
      role: "ADMIN",
    },
  });

  const camilaUser = await prisma.user.upsert({
    where: { email: "camila@nailpro.com" },
    update: {},
    create: {
      companyId: company.id,
      name: "Camila",
      email: "camila@nailpro.com",
      passwordHash,
      role: "PROFESSIONAL",
    },
  });

  const julianaUser = await prisma.user.upsert({
    where: { email: "juliana@nailpro.com" },
    update: {},
    create: {
      companyId: company.id,
      name: "Juliana",
      email: "juliana@nailpro.com",
      passwordHash,
      role: "PROFESSIONAL",
    },
  });

  const camila = await prisma.professional.upsert({
    where: { userId: camilaUser.id },
    update: {},
    create: {
      companyId: company.id,
      userId: camilaUser.id,
      name: "Camila",
      specialties: ["Manicure", "Pedicure", "Esmaltação em gel"],
      active: true,
    },
  });

  const juliana = await prisma.professional.upsert({
    where: { userId: julianaUser.id },
    update: {},
    create: {
      companyId: company.id,
      userId: julianaUser.id,
      name: "Juliana",
      specialties: ["Alongamento", "Nail art", "Blindagem"],
      active: true,
    },
  });

  for (const professional of [camila, juliana]) {
    for (let weekday = 1; weekday <= 6; weekday++) {
      await prisma.professionalWorkingHour.upsert({
        where: { professionalId_weekday: { professionalId: professional.id, weekday } },
        update: {},
        create: { professionalId: professional.id, weekday, startTime: "09:00", endTime: "19:00", breakStart: "12:00", breakEnd: "13:00" },
      });
    }
  }

  const servicesData = [
    { name: "Manicure", description: "Cuidado completo das unhas das mãos", price: 35, durationMinutes: 40 },
    { name: "Pedicure", description: "Cuidado completo das unhas dos pés", price: 40, durationMinutes: 50 },
    { name: "Esmaltação em Gel", description: "Esmalte em gel com maior durabilidade", price: 80, durationMinutes: 60 },
    { name: "Mão e Pé", description: "Combo manicure e pedicure", price: 70, durationMinutes: 90 },
  ];

  const services = [];
  for (const s of servicesData) {
    const id = `${company.id}-${s.name.toLowerCase().replace(/\s+/g, "-").replace(/\+/g, "e")}`;
    const service = await prisma.service.upsert({
      where: { id },
      update: {},
      create: { id, companyId: company.id, ...s },
    });
    services.push(service);
  }

  for (const professional of [camila, juliana]) {
    for (const service of services) {
      await prisma.professionalService.upsert({
        where: { professionalId_serviceId: { professionalId: professional.id, serviceId: service.id } },
        update: {},
        create: { professionalId: professional.id, serviceId: service.id },
      });
    }
  }

  await prisma.systemSetting.upsert({
    where: { companyId_key: { companyId: company.id, key: "system_name" } },
    update: {},
    create: { companyId: company.id, key: "system_name", value: company.name },
  });

  await prisma.systemSetting.upsert({
    where: { companyId_key: { companyId: company.id, key: "shop_whatsapp" } },
    update: {},
    create: { companyId: company.id, key: "shop_whatsapp", value: "+5500000000000" },
  });

  return {
    admin: admin.email,
    company: company.slug,
    credentials: {
      superAdmin: superAdmin.created ? { email: superAdmin.email } : null,
      companyAccounts: !adminExisted
        ? { password: companyPassword, emails: [companyAdminEmail, "camila@nailpro.com", "juliana@nailpro.com"] }
        : null,
    },
  };
}
