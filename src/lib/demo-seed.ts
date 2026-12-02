import { prisma } from "@/lib/prisma";
import type { AppointmentStatus, PaymentMethod } from "@prisma/client";

/**
 * Dados de DEMONSTRAÇÃO: catálogo de serviços ampliado, clientes e um
 * histórico de atendimentos com pagamentos — para o sistema ter conteúdo
 * real de exercitar (dashboard, calendário, relatórios, financeiro).
 *
 * Separado de `runSeed` (dados essenciais do sistema) de propósito: aqui é
 * conteúdo descartável. Tudo usa IDs determinísticos com prefixo `demo-`,
 * então rodar duas vezes atualiza em vez de duplicar, e dá para remover
 * tudo depois filtrando por esse prefixo — ver `removeDemoData()`.
 */

const DEMO_PREFIX = "demo-";

/** PRNG com semente fixa: as execuções geram sempre o mesmo conjunto. */
function makeRandom(seed: number) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SERVICES = [
  { slug: "manicure", name: "Manicure", description: "Cuidado completo das unhas das mãos com esmaltação", price: 35, durationMinutes: 40 },
  { slug: "pedicure", name: "Pedicure", description: "Cuidado completo das unhas dos pés com esmaltação", price: 40, durationMinutes: 50 },
  { slug: "mao-e-pe", name: "Mão e Pé", description: "Manicure e pedicure no mesmo atendimento", price: 70, durationMinutes: 90 },
  { slug: "esmaltacao-gel", name: "Esmaltação em Gel", description: "Esmalte em gel com maior durabilidade", price: 80, durationMinutes: 60 },
  { slug: "alongamento-fibra", name: "Alongamento em Fibra", description: "Alongamento das unhas com fibra de vidro", price: 180, durationMinutes: 120 },
  { slug: "alongamento-gel", name: "Alongamento em Gel", description: "Alongamento das unhas com gel", price: 160, durationMinutes: 120 },
  { slug: "manutencao-alongamento", name: "Manutenção de Alongamento", description: "Manutenção das unhas alongadas", price: 110, durationMinutes: 90 },
  { slug: "blindagem", name: "Blindagem", description: "Reforço da unha natural com gel", price: 90, durationMinutes: 60 },
  { slug: "nail-art", name: "Nail Art", description: "Decoração artística nas unhas", price: 30, durationMinutes: 30 },
  { slug: "remocao", name: "Remoção", description: "Remoção de gel ou alongamento", price: 40, durationMinutes: 30 },
  { slug: "spa-dos-pes", name: "Spa dos Pés", description: "Esfoliação e hidratação dos pés", price: 60, durationMinutes: 45 },
  { slug: "hidratacao-maos", name: "Hidratação das Mãos", description: "Tratamento hidratante para mãos e cutículas", price: 35, durationMinutes: 30 },
];

const CUSTOMERS = [
  "Ana Silva", "Mariana Oliveira", "Beatriz Santos", "Carla Mendes", "Rafaela Souza",
  "Larissa Almeida", "Bruna Costa", "Fernanda Rocha", "Tatiane Barros", "Gabriela Lima",
  "Patrícia Martins", "Vitória Cardoso", "Mônica Ferreira", "Daniela Ribeiro", "Amanda Gomes",
  "Leila Pinto", "Giovana Araújo", "Eduarda Nunes", "Fabiana Dias", "Renata Teixeira",
  "Paula Henrique", "Otávia Moreira", "Sandra Freitas", "Isabela Carvalho",
];

const PAYMENT_METHODS: PaymentMethod[] = ["PIX", "CASH", "CREDIT_CARD", "DEBIT_CARD"];

function dateOnlyUTC(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function timeOn(day: Date, minutesFromMidnight: number) {
  return new Date(day.getTime() + minutesFromMidnight * 60_000);
}

export async function runDemoSeed(companyId: string) {
  const random = makeRandom(20260827);

  // --- Catálogo de serviços -------------------------------------------------
  const services = [];
  for (const s of SERVICES) {
    const id = `${DEMO_PREFIX}${companyId}-svc-${s.slug}`;
    services.push(
      await prisma.service.upsert({
        where: { id },
        update: { name: s.name, description: s.description, price: s.price, durationMinutes: s.durationMinutes },
        create: { id, companyId, name: s.name, description: s.description, price: s.price, durationMinutes: s.durationMinutes },
      })
    );
  }

  // Habilita todos os serviços para os profissionais ativos.
  const professionals = await prisma.professional.findMany({ where: { companyId, active: true }, orderBy: { name: "asc" } });
  if (professionals.length === 0) {
    throw new Error("Nenhum profissional ativo encontrado — rode o seed principal antes do seed de demonstração.");
  }
  for (const professional of professionals) {
    for (const service of services) {
      await prisma.professionalService.upsert({
        where: { professionalId_serviceId: { professionalId: professional.id, serviceId: service.id } },
        update: {},
        create: { professionalId: professional.id, serviceId: service.id },
      });
    }
  }

  // --- Clientes -----------------------------------------------------------
  const customers = [];
  for (let i = 0; i < CUSTOMERS.length; i++) {
    const fullName = CUSTOMERS[i];
    const whatsapp = `+55319${String(70000000 + i * 137).padStart(8, "0")}`;
    const [first, last] = fullName.toLowerCase().split(" ");
    customers.push(
      await prisma.customer.upsert({
        where: { companyId_whatsapp: { companyId, whatsapp } },
        update: {},
        create: {
          id: `${DEMO_PREFIX}${companyId}-cus-${String(i).padStart(3, "0")}`,
          companyId,
          fullName,
          whatsapp,
          email: `${first}.${last}@example.com`,
          birthDate: new Date(Date.UTC(1980 + (i % 25), i % 12, ((i * 7) % 27) + 1)),
        },
      })
    );
  }

  // --- Atendimentos -------------------------------------------------------
  // 45 dias para trás (histórico/faturamento) e 10 para frente (agenda).
  const today = dateOnlyUTC(new Date());
  let appointmentSeq = 0;
  let created = 0;

  for (let offset = -45; offset <= 10; offset++) {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() + offset);
    if (day.getUTCDay() === 0) continue; // domingo: fechado (expediente é seg–sáb)

    for (const professional of professionals) {
      // Começa às 09:00; pula o almoço (12:00–13:00); encerra às 19:00.
      let cursor = 9 * 60;
      const perDay = 3 + Math.floor(random() * 4); // 3 a 6 atendimentos

      for (let n = 0; n < perDay; n++) {
        const service = services[Math.floor(random() * services.length)];
        const duration = service.durationMinutes;

        if (cursor < 13 * 60 && cursor + duration > 12 * 60) cursor = 13 * 60; // almoço
        if (cursor + duration > 19 * 60) break;

        const customer = customers[Math.floor(random() * customers.length)];
        const startTime = timeOn(day, cursor);
        const endTime = timeOn(day, cursor + duration);

        let status: AppointmentStatus;
        if (offset < 0) {
          const roll = random();
          status = roll < 0.86 ? "COMPLETED" : roll < 0.94 ? "CANCELLED" : "NO_SHOW";
        } else if (offset === 0) {
          status = startTime < new Date() ? "COMPLETED" : random() < 0.7 ? "CONFIRMED" : "PENDING";
        } else {
          status = random() < 0.65 ? "CONFIRMED" : "PENDING";
        }

        const id = `${DEMO_PREFIX}${companyId}-apt-${String(appointmentSeq++).padStart(5, "0")}`;
        const price = Number(service.price);

        await prisma.appointment.upsert({
          where: { id },
          update: {},
          create: {
            id,
            companyId,
            customerId: customer.id,
            professionalId: professional.id,
            appointmentDate: day,
            startTime,
            endTime,
            totalPrice: price,
            totalDurationMin: duration,
            status,
            completedAt: status === "COMPLETED" ? endTime : null,
            cancelledAt: status === "CANCELLED" ? startTime : null,
            confirmedAt: status === "CONFIRMED" || status === "COMPLETED" ? startTime : null,
            services: {
              create: [
                {
                  serviceId: service.id,
                  serviceName: service.name,
                  priceAtBooking: price,
                  durationAtBooking: duration,
                },
              ],
            },
          },
        });
        created++;

        // Pagamento + lançamento financeiro para atendimentos concluídos.
        if (status === "COMPLETED") {
          const seqSuffix = String(appointmentSeq - 1).padStart(5, "0");
          const paymentId = `${DEMO_PREFIX}${companyId}-pay-${seqSuffix}`;
          const method = PAYMENT_METHODS[Math.floor(random() * PAYMENT_METHODS.length)];
          await prisma.payment.upsert({
            where: { id: paymentId },
            update: {},
            create: {
              id: paymentId,
              companyId,
              appointmentId: id,
              customerId: customer.id,
              amount: price,
              paymentMethod: method,
              paidAt: endTime,
            },
          });
          const ftxId = `${DEMO_PREFIX}${companyId}-ftx-${seqSuffix}`;
          await prisma.financialTransaction.upsert({
            where: { id: ftxId },
            update: {},
            create: {
              id: ftxId,
              companyId,
              type: "INCOME",
              category: "Serviços",
              description: `${service.name} — ${customer.fullName}`,
              amount: price,
              transactionDate: endTime,
              paymentMethod: method,
              appointmentId: id,
              customerId: customer.id,
              status: "PAID",
            },
          });
        }

        cursor += duration + 10; // 10 min de intervalo entre atendimentos
      }
    }
  }

  return { services: services.length, customers: customers.length, appointments: created };
}

/**
 * Remove tudo que `runDemoSeed` criou, identificado pelo prefixo `demo-`.
 * A ordem respeita as foreign keys: primeiro o que aponta para o
 * agendamento, depois o agendamento, e só então serviços e clientes.
 */
export async function removeDemoData(companyId: string) {
  const prefix = `${DEMO_PREFIX}${companyId}-`;
  const demoId = { id: { startsWith: prefix }, companyId };

  const financialTransactions = await prisma.financialTransaction.deleteMany({ where: demoId });
  const payments = await prisma.payment.deleteMany({ where: demoId });
  const appointmentServices = await prisma.appointmentService.deleteMany({
    where: { appointmentId: { startsWith: prefix } },
  });
  const appointments = await prisma.appointment.deleteMany({ where: demoId });
  const professionalServices = await prisma.professionalService.deleteMany({
    where: { serviceId: { startsWith: prefix } },
  });
  const services = await prisma.service.deleteMany({ where: demoId });
  const customers = await prisma.customer.deleteMany({ where: demoId });

  return {
    financialTransactions: financialTransactions.count,
    payments: payments.count,
    appointmentServices: appointmentServices.count,
    appointments: appointments.count,
    professionalServices: professionalServices.count,
    services: services.count,
    customers: customers.count,
  };
}
