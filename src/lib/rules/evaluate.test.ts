import { describe, it, expect } from "vitest";
import { compare, evaluateCondition, evaluateRule, planActions, type EvalContext } from "@/lib/rules/evaluate";
import type { Ad, AutomationRule } from "@/lib/types";

// "Ahora" fijo: 11-ene-2026 → un anuncio creado el 01-ene lleva 10 días encendido.
const NOW = Date.parse("2026-01-11T00:00:00Z");
const ctx: EvalContext = { now: NOW };

function makeAd(over: Partial<Ad> = {}): Ad {
  return {
    id: "ad_1",
    adAccountId: "acc",
    campaignId: "c",
    campaignName: "C",
    adsetId: "as",
    adsetName: "AS",
    videoId: "v",
    productId: "p",
    metaAdId: "m",
    name: "Anuncio Test",
    copy: "",
    status: "active",
    createdAt: "2026-01-01T00:00:00Z",
    dailyBudget: 5000,
    metrics: { spend: 30000, impressions: 100000, clicks: 1500, ctr: 1.5, cpa: 2000, roas: 1.2, purchases: 15, frequency: 2.1 },
    ...over,
  };
}

function makeRule(over: Partial<AutomationRule> = {}): AutomationRule {
  return {
    id: "rule_1",
    adAccountId: "acc",
    name: "Regla Test",
    enabled: true,
    logic: "AND",
    conditions: [{ metric: "cpa", op: ">", value: 1500, windowDays: 0 }],
    action: { type: "pause" },
    schedule: "daily",
    createdAt: "2026-01-01T00:00:00Z",
    ...over,
  };
}

describe("compare", () => {
  it("evalúa los operadores", () => {
    expect(compare(5, ">", 3)).toBe(true);
    expect(compare(3, ">=", 3)).toBe(true);
    expect(compare(2, "<", 3)).toBe(true);
    expect(compare(3, "<=", 3)).toBe(true);
    expect(compare(3, "==", 3)).toBe(true);
    expect(compare(3, "==", 4)).toBe(false);
  });
});

describe("evaluateCondition", () => {
  it("lee la métrica correcta del anuncio", () => {
    const ad = makeAd({ metrics: { ...makeAd().metrics, roas: 4 } });
    expect(evaluateCondition(ad, { metric: "roas", op: ">=", value: 3, windowDays: 0 }, ctx)).toBe(true);
    expect(evaluateCondition(ad, { metric: "roas", op: ">", value: 5, windowDays: 0 }, ctx)).toBe(false);
  });

  it("days_active mide la antigüedad desde createdAt", () => {
    const ad = makeAd(); // creado 01-ene, ahora 11-ene → 10 días
    expect(evaluateCondition(ad, { metric: "days_active", op: ">=", value: 5, windowDays: 0 }, ctx)).toBe(true);
    expect(evaluateCondition(ad, { metric: "days_active", op: ">=", value: 15, windowDays: 0 }, ctx)).toBe(false);
    const nuevo = makeAd({ createdAt: "2026-01-10T00:00:00Z" }); // 1 día
    expect(evaluateCondition(nuevo, { metric: "days_active", op: ">=", value: 5, windowDays: 0 }, ctx)).toBe(false);
  });

  it("frequency lee la frecuencia (fatiga)", () => {
    const ad = makeAd({ metrics: { ...makeAd().metrics, frequency: 3.5 } });
    expect(evaluateCondition(ad, { metric: "frequency", op: ">", value: 3, windowDays: 0 }, ctx)).toBe(true);
  });

  it("usa la ventana de N días cuando hay histórico", () => {
    const ad = makeAd({ metrics: { ...makeAd().metrics, roas: 5 } }); // snapshot bueno
    const ventana: EvalContext = {
      now: NOW,
      windowMetrics: (_a, days) => (days === 15 ? { ...ad.metrics, roas: 0.5 } : null), // últimos 15d: malo
    };
    // Con ventana de 15 días el ROAS real es 0.5 < 1 → dispara
    expect(evaluateCondition(ad, { metric: "roas", op: "<", value: 1, windowDays: 15 }, ventana)).toBe(true);
    // Sin histórico (windowMetrics devuelve null para otra ventana) cae al snapshot (5)
    expect(evaluateCondition(ad, { metric: "roas", op: "<", value: 1, windowDays: 7 }, ventana)).toBe(false);
  });
});

describe("evaluateRule", () => {
  it("AND requiere todas las condiciones", () => {
    const rule = makeRule({
      logic: "AND",
      conditions: [
        { metric: "cpa", op: ">", value: 1500, windowDays: 0 },
        { metric: "spend", op: ">", value: 50000, windowDays: 0 },
      ],
    });
    expect(evaluateRule(makeAd(), rule, ctx).matches).toBe(false);
  });

  it("guarda de tiempo: no dispara si el anuncio es muy nuevo", () => {
    // Pausá si ROAS < 1 PERO solo si ya lleva ≥ 5 días encendido.
    const rule = makeRule({
      logic: "AND",
      conditions: [
        { metric: "roas", op: "<", value: 1, windowDays: 0 },
        { metric: "days_active", op: ">=", value: 5, windowDays: 0 },
      ],
    });
    const maloYNuevo = makeAd({ createdAt: "2026-01-10T00:00:00Z", metrics: { ...makeAd().metrics, roas: 0.5 } }); // 1 día
    const maloYViejo = makeAd({ createdAt: "2026-01-01T00:00:00Z", metrics: { ...makeAd().metrics, roas: 0.5 } }); // 10 días
    expect(evaluateRule(maloYNuevo, rule, ctx).matches).toBe(false); // protegido por la guarda
    expect(evaluateRule(maloYViejo, rule, ctx).matches).toBe(true);
  });

  it("OR requiere al menos una", () => {
    const rule = makeRule({
      logic: "OR",
      conditions: [
        { metric: "cpa", op: ">", value: 1500, windowDays: 0 },
        { metric: "spend", op: ">", value: 50000, windowDays: 0 },
      ],
    });
    expect(evaluateRule(makeAd(), rule, ctx).matches).toBe(true);
  });

  it("guarda de antigüedad: no actúa si el anuncio es más nuevo que la ventana más larga", () => {
    // Regla que mira los últimos 14 días; condición que daría true (roas 0.5 < 1).
    const rule = makeRule({ conditions: [{ metric: "roas", op: "<", value: 1, windowDays: 14 }] });
    const malo = { ...makeAd().metrics, roas: 0.5 };
    const nuevo = makeAd({ createdAt: "2026-01-01T00:00:00Z", metrics: malo }); // 10 días < 14
    const viejo = makeAd({ createdAt: "2025-12-20T00:00:00Z", metrics: malo }); // 22 días ≥ 14
    expect(evaluateRule(nuevo, rule, ctx).matches).toBe(false); // protegido por antigüedad
    expect(evaluateRule(viejo, rule, ctx).matches).toBe(true);
  });

  it("la guarda de antigüedad no aplica con ventana 0 (período global)", () => {
    const rule = makeRule({ conditions: [{ metric: "roas", op: "<", value: 1, windowDays: 0 }] });
    const nuevo = makeAd({ createdAt: "2026-01-10T00:00:00Z", metrics: { ...makeAd().metrics, roas: 0.5 } }); // 1 día
    expect(evaluateRule(nuevo, rule, ctx).matches).toBe(true);
  });

  it("una regla deshabilitada nunca dispara", () => {
    expect(evaluateRule(makeAd(), makeRule({ enabled: false }), ctx).matches).toBe(false);
  });

  it("expone el resultado de cada condición", () => {
    const { conditionResults } = evaluateRule(makeAd(), makeRule(), ctx);
    expect(conditionResults).toEqual([true]);
  });
});

describe("planActions", () => {
  it("planifica pausa para anuncios que matchean", () => {
    const actions = planActions(makeRule(), [makeAd()], ctx);
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe("pause");
  });

  it("ignora anuncios pausados", () => {
    expect(planActions(makeRule(), [makeAd({ status: "paused" })], ctx)).toHaveLength(0);
  });

  it("ignora anuncios de otra cuenta", () => {
    expect(planActions(makeRule(), [makeAd({ adAccountId: "otra" })], ctx)).toHaveLength(0);
  });

  it("regla acotada a una campaña ignora anuncios de otras campañas", () => {
    const rule = makeRule({ campaignId: "camp_A" });
    const enCampaña = makeAd({ campaignId: "camp_A" });
    const otra = makeAd({ id: "ad_2", campaignId: "camp_B" });
    const actions = planActions(rule, [enCampaña, otra], ctx);
    expect(actions).toHaveLength(1);
    expect(actions[0].adId).toBe("ad_1");
  });

  it("calcula el nuevo presupuesto al escalar", () => {
    const rule = makeRule({
      conditions: [{ metric: "roas", op: ">", value: 1, windowDays: 0 }],
      action: { type: "scale", budgetPct: 20 },
    });
    const actions = planActions(rule, [makeAd({ dailyBudget: 5000 })], ctx);
    expect(actions[0].actionType).toBe("scale");
    expect(actions[0].newDailyBudget).toBe(6000);
  });
});
