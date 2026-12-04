import { describe, expect, it } from "vitest";
import { appointmentReminderTemplate, appointmentScheduledByShopTemplate, morningReminderTemplate, recurringScheduledByShopTemplate } from "../whatsapp/templates";
import { ensureObservation } from "../whatsapp/automation-defs";

const wall = (y: number, m: number, d: number, h = 0, min = 0) => new Date(Date.UTC(y, m - 1, d, h, min));

describe("templates de agendamento feito pela manicure", () => {
  it("horário avulso", () => {
    const text = appointmentScheduledByShopTemplate({
      customerName: "João",
      companyName: "IDNails",
      date: "07/10/2026",
      time: "15:00",
      professionalName: "Marcos",
      services: ["Manicure", "Pedicure"],
      totalPrice: "80,00",
    });
    expect(text).toContain("A IDNails acabou de agendar um horário para você");
    expect(text).toContain("07/10/2026");
    expect(text).toContain("• Pedicure");
    expect(text).toContain("R$ 80,00");
  });

  it("horário + recorrência", () => {
    const text = recurringScheduledByShopTemplate({
      customerName: "João",
      companyName: "IDNails",
      serviceName: "Manicure Simples",
      professionalName: "Marcos",
      frequencyLabel: "Toda semana",
      dates: [wall(2026, 10, 7, 15), wall(2026, 10, 14, 15)],
      moreCount: 3,
      conflictCount: 1,
    });
    expect(text).toContain("agendar seu horário e a sua recorrência");
    expect(text).toContain("• qua, 07/10 às 15:00");
    expect(text).toContain("• qua, 14/10 às 15:00");
    expect(text).toContain("e mais 3 data(s)");
    expect(text).toContain("1 data(s) não tinham vaga");
  });

  it("lembrete das 7h: um ou vários horários", () => {
    const one = morningReminderTemplate({
      customerName: "João",
      companyName: "IDNails",
      items: [{ time: "15:00", professionalName: "Marcos", services: ["Manicure"] }],
    });
    expect(one).toContain("Bom dia, João!");
    expect(one).toContain("Você tem um horário marcado hoje");
    expect(one).toContain("⏰ 15:00 — Manicure com Marcos");

    const many = morningReminderTemplate({
      customerName: "João",
      companyName: "IDNails",
      items: [
        { time: "09:00", professionalName: "Marcos", services: ["Manicure"] },
        { time: "17:30", professionalName: "Arthur", services: ["Pedicure", "Hidratação"] },
      ],
    });
    expect(many).toContain("Você tem horários marcados hoje");
    expect(many).toContain("⏰ 17:30 — Pedicure, Hidratação com Arthur");
  });

  it("lembrete da manhã leva o link de confirmação (um ou vários horários)", () => {
    const one = morningReminderTemplate({
      customerName: "João",
      companyName: "IDNails",
      items: [{ time: "15:00", professionalName: "Marcos", services: ["Manicure"], confirmUrl: "https://x.com/confirmar/aaa" }],
    });
    expect(one).toContain("✅ Confirme seu horário com um toque:\nhttps://x.com/confirmar/aaa");

    const many = morningReminderTemplate({
      customerName: "João",
      companyName: "IDNails",
      items: [
        { time: "09:00", professionalName: "Marcos", services: ["Manicure"], confirmUrl: "https://x.com/confirmar/aaa" },
        { time: "17:30", professionalName: "Arthur", services: ["Pedicure"], confirmUrl: "https://x.com/confirmar/bbb" },
      ],
    });
    expect(many).toContain("⏰ 09:00 → https://x.com/confirmar/aaa");
    expect(many).toContain("⏰ 17:30 → https://x.com/confirmar/bbb");

    const none = morningReminderTemplate({
      customerName: "João",
      companyName: "IDNails",
      items: [{ time: "15:00", professionalName: "Marcos", services: ["Manicure"] }],
    });
    expect(none).not.toContain("Confirme");
    expect(none).not.toContain("\n\n\n");
  });
});

describe("observação do agendamento nos lembretes", () => {
  const base = { customerName: "João", companyName: "IDNails", date: "07/10/2026", time: "15:00", professionalName: "Marcos", services: ["Manicure"], totalPrice: "45,00" };

  it("lembrete antes do horário mostra a observação", () => {
    const text = appointmentReminderTemplate({ ...base, notes: "unhas curtas, esmalte nude", when: "amanhã" });
    expect(text).toContain("📝 Observação: unhas curtas, esmalte nude");
  });
  it("sem observação, o lembrete não ganha linha vazia nem o rótulo", () => {
    const text = appointmentReminderTemplate({ ...base, notes: null, when: "amanhã" });
    expect(text).not.toContain("Observação");
    expect(text).not.toMatch(/\n{3,}/);
  });
  it("observação com quebras de linha vira uma linha só", () => {
    expect(appointmentReminderTemplate({ ...base, notes: "unhas\ncurtas,\n  esmalte nude", when: "hoje" })).toContain("📝 Observação: unhas curtas, esmalte nude");
  });
  it("lembrete da manhã traz a observação de cada horário", () => {
    const text = morningReminderTemplate({
      customerName: "João",
      companyName: "IDNails",
      items: [
        { time: "09:00", professionalName: "Marcos", services: ["Manicure"], notes: "unhas curtas, esmalte nude" },
        { time: "15:00", professionalName: "Marcos", services: ["Pedicure"] },
      ],
    });
    expect(text).toContain("⏰ 09:00 — Manicure com Marcos\n📝 Observação: unhas curtas, esmalte nude");
    expect(text).toContain("⏰ 15:00 — Pedicure com Marcos");
    expect(text.match(/Observação/g)).toHaveLength(1);
  });
});

describe("ensureObservation (texto personalizado sem o campo)", () => {
  const note = "📝 Observação: unhas curtas, esmalte nude";
  it("acrescenta no fim quando o texto não usa {observacao}", () => {
    expect(ensureObservation("Olá! Seu horário é amanhã.", "Olá! Seu horário é {quando}.", note)).toBe(`Olá! Seu horário é amanhã.\n\n${note}`);
  });
  it("não repete quando o texto já usa {observacao}", () => {
    expect(ensureObservation(`Oi\n${note}`, "Oi\n{observacao}", note)).toBe(`Oi\n${note}`);
  });
  it("sem observação, não muda nada", () => {
    expect(ensureObservation("Oi", "Oi", "")).toBe("Oi");
    expect(ensureObservation("Oi", "Oi", undefined)).toBe("Oi");
  });
});
