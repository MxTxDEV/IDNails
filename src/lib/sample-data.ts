import { prisma } from "@/lib/prisma";
import type { AppointmentStatus, PaymentMethod } from "@prisma/client";

/**
 * Dados de EXEMPLO: catálogo de serviços ampliado, clientes e um
 * histórico de atendimentos com pagamentos — para o sistema ter conteúdo
 * real de exercitar (dashboard, calendário, relatórios, financeiro).
 *
 * Separado de `runSeed` (dados essenciais do sistema) de propósito: aqui é
 * conteúdo descartável. Tudo usa IDs determinísticos com prefixo `seed-`,
 * então rodar duas vezes atualiza em vez de duplicar, e dá para remover
 * tudo depois filtrando por esse prefixo — ver `removeSampleData()`.
 */

const NEW_PREFIX = "seed-";
/**
 * Prefixo usado antes da renomeação. Os registros já gravados no banco
 * mantêm esses IDs (são chaves internas, nunca aparecem na tela), então a
 * remoção continua reconhecendo os dois prefixos.
 */
const LEGACY_PREFIX = "demo-";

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
  { slug: "banho-de-gel", name: "Banho de Gel", description: "Camada de gel para fortalecer a unha natural", price: 70, durationMinutes: 60 },
  { slug: "francesinha", name: "Francesinha", description: "Esmaltação clássica com ponta branca", price: 45, durationMinutes: 40 },
  { slug: "cutilagem", name: "Cutilagem", description: "Remoção de cutículas e lixamento", price: 25, durationMinutes: 20 },
  { slug: "unha-postica", name: "Unha Postiça", description: "Aplicação de unhas postiças com acabamento", price: 60, durationMinutes: 50 },
  { slug: "alongamento-fibra", name: "Alongamento em Fibra", description: "Alongamento das unhas com fibra de vidro", price: 180, durationMinutes: 120 },
  { slug: "alongamento-gel", name: "Alongamento em Gel", description: "Alongamento das unhas com gel", price: 160, durationMinutes: 120 },
  { slug: "manutencao-alongamento", name: "Manutenção de Alongamento", description: "Manutenção das unhas alongadas", price: 110, durationMinutes: 90 },
  { slug: "blindagem", name: "Blindagem", description: "Reforço da unha natural com gel", price: 90, durationMinutes: 60 },
  { slug: "nail-art", name: "Nail Art", description: "Decoração artística nas unhas", price: 30, durationMinutes: 30 },
  { slug: "remocao", name: "Remoção", description: "Remoção de gel ou alongamento", price: 40, durationMinutes: 30 },
  { slug: "spa-dos-pes", name: "Spa dos Pés", description: "Esfoliação e hidratação dos pés", price: 60, durationMinutes: 45 },
  { slug: "hidratacao-maos", name: "Hidratação das Mãos", description: "Tratamento hidratante para mãos e cutículas", price: 35, durationMinutes: 30 },
];

// Produtos de balcão com estoque inicial (saldo, mínimo, custo, preço). Um deles
// já nasce abaixo do mínimo e outro zerado, pra a tela de Estoque mostrar os alertas.
const PRODUCTS = [
  { slug: "esmalte-rosa-nude", name: "Esmalte Rosa Nude", price: 14.9, cost: 6.5, stock: 24, min: 6 },
  { slug: "esmalte-vermelho-classico", name: "Esmalte Vermelho Clássico", price: 14.9, cost: 6.5, stock: 4, min: 6 },
  { slug: "base-fortalecedora", name: "Base Fortalecedora", price: 29.9, cost: 13.2, stock: 12, min: 4 },
  { slug: "oleo-cuticulas", name: "Óleo de Cutículas", price: 19.9, cost: 8, stock: 15, min: 5 },
  { slug: "lixa-profissional", name: "Lixa Profissional (kit 5)", price: 12, cost: 4.2, stock: 0, min: 5 },
  { slug: "top-coat-brilho", name: "Top Coat Brilho Gel", price: 34.9, cost: 15.5, stock: 8, min: 3 },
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

export async function runSampleData(companyId: string) {
  const random = makeRandom(20260827);
  // Bancos que já receberam os dados com o prefixo antigo continuam usando
  // os mesmos IDs, para rodar de novo atualizar em vez de duplicar.
  const hasLegacy = !!(await prisma.service.findFirst({
    where: { companyId, id: { startsWith: `${LEGACY_PREFIX}${companyId}-` } },
    select: { id: true },
  }));
  const SAMPLE_PREFIX = hasLegacy ? LEGACY_PREFIX : NEW_PREFIX;

  // --- Catálogo de serviços -------------------------------------------------
  const services = [];
  for (const s of SERVICES) {
    const id = `${SAMPLE_PREFIX}${companyId}-svc-${s.slug}`;
    services.push(
      await prisma.service.upsert({
        where: { id },
        update: { name: s.name, description: s.description, price: s.price, durationMinutes: s.durationMinutes },
        create: { id, companyId, name: s.name, description: s.description, price: s.price, durationMinutes: s.durationMinutes },
      })
    );
  }

  // --- Produtos com estoque inicial (movimentação de entrada no razão) -----------
  for (const p of PRODUCTS) {
    const id = `${SAMPLE_PREFIX}${companyId}-prd-${p.slug}`;
    const exists = await prisma.product.findUnique({ where: { id }, select: { id: true } });
    if (exists) continue;
    await prisma.product.create({
      data: { id, companyId, name: p.name, price: p.price, costPrice: p.cost, minStock: p.min, stockQuantity: p.stock, trackStock: true },
    });
    if (p.stock > 0) {
      await prisma.stockMovement.create({
        data: { companyId, productId: id, type: "ENTRY", quantity: p.stock, balanceAfter: p.stock, unitCost: p.cost, note: "Estoque inicial (exemplo)" },
      });
    }
  }

  // Habilita todos os serviços para os profissionais ativos.
  const professionals = await prisma.professional.findMany({ where: { companyId, active: true }, orderBy: { name: "asc" } });
  if (professionals.length === 0) {
    throw new Error("Nenhum profissional ativo encontrado — rode o seed principal antes do seed de dados de exemplo.");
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
          id: `${SAMPLE_PREFIX}${companyId}-cus-${String(i).padStart(3, "0")}`,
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

        const id = `${SAMPLE_PREFIX}${companyId}-apt-${String(appointmentSeq++).padStart(5, "0")}`;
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
          const paymentId = `${SAMPLE_PREFIX}${companyId}-pay-${seqSuffix}`;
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
          const ftxId = `${SAMPLE_PREFIX}${companyId}-ftx-${seqSuffix}`;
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

  return { services: services.length, products: PRODUCTS.length, customers: customers.length, appointments: created };
}

/**
 * Remove tudo que `runSampleData` criou, identificado pelo prefixo `seed-`
 * (ou pelo prefixo antigo, em bancos populados antes da renomeação).
 * A ordem respeita as foreign keys: primeiro o que aponta para o
 * agendamento, depois o agendamento, e só então serviços e clientes.
 */
export async function removeSampleData(companyId: string) {
  const prefixes = [NEW_PREFIX, LEGACY_PREFIX].map((p) => `${p}${companyId}-`);
  const startsWithAny = (field: string) => prefixes.map((prefix) => ({ [field]: { startsWith: prefix } }));
  const sampleId = { OR: startsWithAny("id"), companyId };

  const financialTransactions = await prisma.financialTransaction.deleteMany({ where: sampleId });
  const payments = await prisma.payment.deleteMany({ where: sampleId });
  const appointmentServices = await prisma.appointmentService.deleteMany({
    where: { OR: startsWithAny("appointmentId") },
  });
  const appointments = await prisma.appointment.deleteMany({ where: sampleId });
  const professionalServices = await prisma.professionalService.deleteMany({
    where: { OR: startsWithAny("serviceId") },
  });
  const stockMovements = await prisma.stockMovement.deleteMany({ where: { OR: startsWithAny("productId"), companyId } });
  const products = await prisma.product.deleteMany({ where: sampleId });
  const services = await prisma.service.deleteMany({ where: sampleId });
  const customers = await prisma.customer.deleteMany({ where: sampleId });

  return {
    financialTransactions: financialTransactions.count,
    payments: payments.count,
    appointmentServices: appointmentServices.count,
    appointments: appointments.count,
    professionalServices: professionalServices.count,
    stockMovements: stockMovements.count,
    products: products.count,
    services: services.count,
    customers: customers.count,
  };
}
