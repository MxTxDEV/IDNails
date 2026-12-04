import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { runSampleData } from "@/lib/sample-data";
import { generateSeedPassword } from "@/lib/seed-credentials";

/**
 * Cria uma empresa de TESTE completa (idempotente via upsert): admin, 3
 * profissionais com horário de trabalho definido, e então reaproveita
 * `runSampleData` — o mesmo gerador usado para popular uma empresa real com
 * dados de exemplo — para o catálogo de serviços (12 tipos de serviço),
 * ~24 clientes e o histórico de atendimentos (45 dias pra trás, 10 pra
 * frente, com pagamentos para os concluídos). Só a criação da empresa e
 * dos profissionais é específica daqui; o resto é o gerador de dados de exemplo já testado.
 *
 * Útil para explorar dashboard, calendário, financeiro e relatórios com
 * dados realistas sem mexer na empresa real (IDNails). Usado
 * pelo script `db:seed:test-company`.
 */
export async function runTestCompanySeed() {
  const company = await prisma.company.upsert({
    where: { slug: "esmalteria-teste" },
    update: {},
    create: {
      name: "Esmalteria Teste",
      tradeName: "Esmalteria Teste",
      slug: "esmalteria-teste",
      whatsapp: "+5531999990000",
      status: "ACTIVE",
    },
  });

  const testAdminEmail = "teste@nailpro.com";
  const adminExisted = !!(await prisma.user.findUnique({ where: { email: testAdminEmail }, select: { id: true } }));
  const sharedPassword = generateSeedPassword();
  const passwordHash = await bcrypt.hash(sharedPassword, 12);

  await prisma.user.upsert({
    where: { email: testAdminEmail },
    update: {},
    create: {
      companyId: company.id,
      name: "Administrador Teste",
      email: testAdminEmail,
      passwordHash,
      role: "ADMIN",
    },
  });

  const PROFESSIONALS_DATA = [
    { slug: "camila", name: "Camila", specialties: ["Manicure", "Pedicure", "Esmaltação em gel"] },
    { slug: "juliana", name: "Juliana", specialties: ["Alongamento em fibra", "Alongamento em gel", "Manutenção"] },
    { slug: "patricia", name: "Patrícia", specialties: ["Nail art", "Blindagem", "Spa dos pés"] },
  ];

  const professionals = [];
  for (const b of PROFESSIONALS_DATA) {
    const email = `${b.slug}@nailpro.com`;
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { companyId: company.id, name: b.name, email, passwordHash, role: "PROFESSIONAL" },
    });
    const professional = await prisma.professional.upsert({
      where: { userId: user.id },
      update: {},
      create: { companyId: company.id, userId: user.id, name: b.name, specialties: b.specialties, active: true },
    });
    professionals.push(professional);

    for (let weekday = 1; weekday <= 6; weekday++) {
      await prisma.professionalWorkingHour.upsert({
        where: { professionalId_weekday: { professionalId: professional.id, weekday } },
        update: {},
        create: { professionalId: professional.id, weekday, startTime: "09:00", endTime: "19:00", breakStart: "12:00", breakEnd: "13:00" },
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
    create: { companyId: company.id, key: "shop_whatsapp", value: company.whatsapp ?? "" },
  });

  const sample = await runSampleData(company.id);

  return {
    company: company.slug,
    admin: testAdminEmail,
    professionals: professionals.length,
    ...sample,
    credentials: !adminExisted
      ? { password: sharedPassword, emails: [testAdminEmail, ...PROFESSIONALS_DATA.map((b) => `${b.slug}@nailpro.com`)] }
      : null,
  };
}
