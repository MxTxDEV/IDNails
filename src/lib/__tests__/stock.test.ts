import { describe, expect, it } from "vitest";
import { adjustmentDelta, groupProductDemand, movingAverageCost, stockStatus, stockValue } from "../stock";

describe("stockStatus", () => {
  const base = { trackStock: true, stockQuantity: 10, minStock: 3 };
  it("sem controle não alerta nunca", () => {
    expect(stockStatus({ ...base, trackStock: false, stockQuantity: 0 })).toBe("untracked");
  });
  it("zerado = sem estoque", () => {
    expect(stockStatus({ ...base, stockQuantity: 0 })).toBe("out");
  });
  it("no mínimo ou abaixo = baixo", () => {
    expect(stockStatus({ ...base, stockQuantity: 3 })).toBe("low");
    expect(stockStatus({ ...base, stockQuantity: 1 })).toBe("low");
  });
  it("acima do mínimo = ok", () => {
    expect(stockStatus({ ...base, stockQuantity: 4 })).toBe("ok");
  });
  it("mínimo 0 desliga o alerta de baixo (só avisa quando zera)", () => {
    expect(stockStatus({ ...base, minStock: 0, stockQuantity: 1 })).toBe("ok");
  });
});

describe("movingAverageCost", () => {
  it("pondera pelo saldo existente", () => {
    // 10 un. a R$ 5,00 + 10 un. a R$ 7,00 = R$ 6,00
    expect(movingAverageCost(10, 5, 10, 7)).toBe(6);
  });
  it("arredonda para centavos", () => {
    // (3×10 + 1×11) / 4 = 10,25 ; (1×10 + 2×11) / 3 = 10,666… → 10,67
    expect(movingAverageCost(3, 10, 1, 11)).toBe(10.25);
    expect(movingAverageCost(1, 10, 2, 11)).toBe(10.67);
  });
  it("saldo zerado: o custo vira o da entrada", () => {
    expect(movingAverageCost(0, 99, 5, 4.5)).toBe(4.5);
  });
  it("entrada sem custo informado mantém o custo atual", () => {
    expect(movingAverageCost(10, 5, 10, null)).toBe(5);
    expect(movingAverageCost(10, 5, 10, undefined)).toBe(5);
  });
  it("entrada com quantidade inválida não mexe no custo", () => {
    expect(movingAverageCost(10, 5, 0, 9)).toBe(5);
  });
});

describe("stockValue", () => {
  it("saldo × custo médio", () => {
    expect(stockValue(12, 6.5)).toBe(78);
    expect(stockValue(3, 10.67)).toBe(32.01);
  });
  it("saldo negativo (não deveria existir) vira 0", () => {
    expect(stockValue(-2, 5)).toBe(0);
  });
});

describe("groupProductDemand", () => {
  it("soma linhas repetidas do mesmo produto e ignora serviços", () => {
    const demand = groupProductDemand([
      { type: "PRODUCT", id: "a", quantity: 2 },
      { type: "SERVICE", id: "s1", quantity: 1 },
      { type: "PRODUCT", id: "a", quantity: 3 },
      { type: "PRODUCT", id: "b", quantity: 1 },
    ]);
    expect(demand.get("a")).toBe(5);
    expect(demand.get("b")).toBe(1);
    expect(demand.has("s1")).toBe(false);
  });
});

describe("adjustmentDelta", () => {
  it("contagem maior sobe, menor desce, igual zera", () => {
    expect(adjustmentDelta(10, 12)).toBe(2);
    expect(adjustmentDelta(10, 7)).toBe(-3);
    expect(adjustmentDelta(10, 10)).toBe(0);
  });
});
