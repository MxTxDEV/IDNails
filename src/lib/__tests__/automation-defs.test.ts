import { describe, expect, it } from "vitest";
import {
  AUTOMATION_KINDS,
  DEFAULT_FOOTER_TEXT,
  applyFooter,
  fixConfirmLinkMisuse,
  DEFAULT_RULES,
  KIND_DEFS,
  describeOffset,
  matchesAudience,
  pickRule,
  renderTemplate,
  sampleVars,
  templateFields,
  validateTemplate,
  whenLabel,
} from "../whatsapp/automation-defs";

describe("renderTemplate", () => {
  it("troca os campos e arruma o que sobrou de campo vazio", () => {
    expect(renderTemplate("Oi, {nome}! Hoje {quando}.", { nome: "Ana", quando: "amanhã" })).toBe("Oi, Ana! Hoje amanhã.");
    const text = renderTemplate("Linha 1\n\n{observacao}\n\nLinha 2", { observacao: "" });
    expect(text).toBe("Linha 1\n\nLinha 2");
    expect(renderTemplate("Total {a}{b}  fim", { a: 1, b: undefined })).toBe("Total 1 fim");
  });
});

describe("validateTemplate", () => {
  it("aceita campos do tipo, recusa desconhecidos, vazio e texto longo", () => {
    expect(validateTemplate("REMINDER_BEFORE", "Oi {nome}, {hora} com {profissional}")).toBeNull();
    expect(validateTemplate("REMINDER_BEFORE", "Oi {nome} {mes}")).toContain("{mes}");
    expect(validateTemplate("CANCELLATION", "   ")).toContain("Escreva");
    expect(validateTemplate("CANCELLATION", "x".repeat(1501))).toContain("passou de");
  });
  it("todo texto padrão só usa campos do próprio tipo", () => {
    for (const kind of AUTOMATION_KINDS) {
      const allowed = new Set(KIND_DEFS[kind].variables.map((v) => v.key));
      for (const field of templateFields(KIND_DEFS[kind].defaultTemplate)) {
        expect(allowed.has(field), `${kind} usa {${field}}`).toBe(true);
      }
      expect(validateTemplate(kind, KIND_DEFS[kind].defaultTemplate)).toBeNull();
    }
  });
  it("sampleVars preenche todos os campos", () => {
    const vars = sampleVars("REMINDER_BEFORE");
    expect(renderTemplate(KIND_DEFS.REMINDER_BEFORE.defaultTemplate, vars)).not.toContain("{");
  });
});

describe("regras padrão", () => {
  it("existe ao menos uma regra de cada tipo e as chaves são únicas", () => {
    for (const kind of AUTOMATION_KINDS) expect(DEFAULT_RULES.some((r) => r.kind === kind)).toBe(true);
    const keys = DEFAULT_RULES.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("describeOffset / whenLabel", () => {
  it("descreve o tempo", () => {
    expect(describeOffset(1440)).toBe("1 dia antes");
    expect(describeOffset(2880)).toBe("2 dias antes");
    expect(describeOffset(120)).toBe("2 horas antes");
    expect(describeOffset(60)).toBe("1 hora antes");
    expect(describeOffset(45)).toBe("45 minutos antes");
    expect(whenLabel(0, "09/10/2026")).toBe("hoje");
    expect(whenLabel(1, "09/10/2026")).toBe("amanhã");
    expect(whenLabel(3, "09/10/2026")).toBe("no dia 09/10/2026");
  });
});

describe("público e escolha da regra", () => {
  const newbie = { recurring: false, hasCompleted: false };
  const regular = { recurring: true, hasCompleted: true };
  it("matchesAudience", () => {
    expect(matchesAudience("ALL", newbie)).toBe(true);
    expect(matchesAudience("RECURRING", newbie)).toBe(false);
    expect(matchesAudience("RECURRING", regular)).toBe(true);
    expect(matchesAudience("NON_RECURRING", regular)).toBe(false);
    expect(matchesAudience("NEW", newbie)).toBe(true);
    expect(matchesAudience("NEW", regular)).toBe(false);
    expect(matchesAudience("RETURNING", regular)).toBe(true);
  });
  it("pickRule: o público específico ganha de 'todos'; desligada não conta", () => {
    const all = { id: "all", enabled: true, audience: "ALL", sortOrder: 0 };
    const rec = { id: "rec", enabled: true, audience: "RECURRING", sortOrder: 1 };
    expect(pickRule([all, rec], regular)?.id).toBe("rec");
    expect(pickRule([all, rec], newbie)?.id).toBe("all");
    expect(pickRule([{ ...all, enabled: false }, rec], newbie)).toBeNull();
    expect(pickRule([all, { ...rec, enabled: false }], regular)?.id).toBe("all");
    expect(pickRule([], regular)).toBeNull();
  });
});

describe("rodapé com o link de agendamento", () => {
  const link = "https://idnails.idsystem.cloud/agendar/idnails-demo";
  const base = { enabled: true, text: DEFAULT_FOOTER_TEXT, link, templateUsesLink: false };
  it("anexa ao fim da mensagem", () => {
    expect(applyFooter("Olá!", base)).toBe(`Olá!\n\n📲 Agende seu horário: ${link}`);
  });
  it("não anexa se desligado, sem link ou se a mensagem já usa o link", () => {
    expect(applyFooter("Olá!", { ...base, enabled: false })).toBe("Olá!");
    expect(applyFooter("Olá!", { ...base, link: null })).toBe("Olá!");
    expect(applyFooter("Olá!", { ...base, templateUsesLink: true })).toBe("Olá!");
  });
  it("o campo {link_agendamento} existe em todas as mensagens e é aceito ao salvar", () => {
    for (const kind of AUTOMATION_KINDS) {
      expect(KIND_DEFS[kind].variables.some((v) => v.key === "link_agendamento")).toBe(true);
      expect(validateTemplate(kind, `${KIND_DEFS[kind].defaultTemplate}\n{link_agendamento}`)).toBeNull();
    }
  });
});

describe("fixConfirmLinkMisuse", () => {
  const tpl = "Olá, {nome}!\n\n✅ Confirme seu horário com um toque:\n{link_agendamento}\n\nAté já";
  it("troca o link de agendar pelo de confirmar quando a mensagem tem o link do agendamento", () => {
    expect(fixConfirmLinkMisuse(tpl, { confirmacao: true, confirmacoes: false })).toBe("Olá, {nome}!\n\n{confirmacao}\n\nAté já");
  });
  it("no lembrete da manhã usa {confirmacoes}", () => {
    expect(fixConfirmLinkMisuse(tpl, { confirmacao: false, confirmacoes: true })).toContain("{confirmacoes}");
  });
  it("não mexe em link de agendar legítimo nem quando não há link de confirmação", () => {
    const ok = "Agende de novo: {link_agendamento}";
    expect(fixConfirmLinkMisuse(ok, { confirmacao: true, confirmacoes: false })).toBe(ok);
    expect(fixConfirmLinkMisuse(tpl, { confirmacao: false, confirmacoes: false })).toBe(tpl);
  });
});
