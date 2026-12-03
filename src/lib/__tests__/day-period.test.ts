import { describe, expect, it } from "vitest";
import { dayRange, formatDayIso, parseDayPeriod, toDayPeriod } from "../day-period";

const TODAY = "2026-12-03";

describe("parseDayPeriod", () => {
  it("aceita um dia válido no passado e hoje", () => {
    expect(parseDayPeriod("day:2026-12-01", TODAY)).toBe("2026-12-01");
    expect(parseDayPeriod("day:2026-12-03", TODAY)).toBe("2026-12-03");
  });
  it("recusa dia futuro", () => {
    expect(parseDayPeriod("day:2026-12-04", TODAY)).toBeNull();
  });
  it("recusa data que não existe", () => {
    expect(parseDayPeriod("day:2026-02-31", TODAY)).toBeNull();
    expect(parseDayPeriod("day:2026-13-01", TODAY)).toBeNull();
  });
  it("recusa lixo, vazio e ano absurdo", () => {
    expect(parseDayPeriod("day:abc", TODAY)).toBeNull();
    expect(parseDayPeriod("month", TODAY)).toBeNull();
    expect(parseDayPeriod(undefined, TODAY)).toBeNull();
    expect(parseDayPeriod("day:0026-12-01", TODAY)).toBeNull();
  });
});

describe("dayRange", () => {
  it("cobre exatamente 24h e traz o dia anterior", () => {
    const r = dayRange("2026-12-01");
    expect(r.from.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-12-02T00:00:00.000Z");
    expect(r.prevFrom.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(r.prevTo.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
  it("vira o mês e o ano certo", () => {
    expect(dayRange("2026-12-31").to.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(dayRange("2026-01-01").prevFrom.toISOString()).toBe("2025-12-31T00:00:00.000Z");
  });
});

describe("formatação", () => {
  it("formata dd/mm/aaaa e monta o parâmetro", () => {
    expect(formatDayIso("2026-12-01")).toBe("01/12/2026");
    expect(toDayPeriod("2026-12-01")).toBe("day:2026-12-01");
  });
});
