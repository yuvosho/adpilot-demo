import { describe, it, expect } from "vitest";
import { buildWindowResolver, type DailyRow } from "@/lib/rules/window";
import { evaluateCondition, type EvalContext } from "@/lib/rules/evaluate";
import type { Ad } from "@/lib/types";

const NOW = Date.parse("2026-01-20T12:00:00Z");

function ad(metaAdId = "m1"): Ad {
  return {
    id: "a", adAccountId: "acc", campaignId: "", campaignName: "", adsetId: "", adsetName: "",
    videoId: "", productId: "", metaAdId, name: "Ad", copy: "", status: "active",
    createdAt: "2026-01-01T00:00:00Z", dailyBudget: 5000,
    metrics: { spend: 0, impressions: 0, clicks: 0, ctr: 0, cpa: 0, roas: 9, purchases: 0 },
  };
}

// 20 días de histórico: primeros días buenos (ROAS alto), últimos 5 malos.
function history(): Map<string, DailyRow[]> {
  const rows: DailyRow[] = [];
  for (let d = 1; d <= 19; d++) {
    const day = `2026-01-${String(d).padStart(2, "0")}`;
    const malo = d >= 15; // del 15 al 19 = últimos ~5 días
    rows.push({
      day,
      spend: 1000,
      impressions: 10000,
      clicks: 200,
      purchases: malo ? 0 : 5,
      revenue: malo ? 200 : 5000, // ROAS diario: malo 0.2x, bueno 5x
    });
  }
  return new Map([["m1", rows]]);
}

describe("buildWindowResolver", () => {
  it("agrega la ventana y recompone ROAS", () => {
    const resolver = buildWindowResolver(history(), NOW);
    // Últimos 5 días (15–19): 5 días malos → revenue 1000 / spend 5000 = 0.2x
    const w5 = resolver(ad(), 5);
    expect(w5?.roas).toBe(0.2);
    expect(w5?.spend).toBe(5000);
    // Últimos 30 días (toda la historia): mezcla → ROAS más alto que 0.2
    const w30 = resolver(ad(), 30);
    expect(w30!.roas).toBeGreaterThan(1);
  });

  it("devuelve null si el anuncio no tiene histórico", () => {
    const resolver = buildWindowResolver(history(), NOW);
    expect(resolver(ad("desconocido"), 7)).toBeNull();
  });

  it("una condición 'ROAS < 1 en últimos 5 días' dispara aunque el snapshot sea bueno", () => {
    const ctx: EvalContext = { now: NOW, windowMetrics: buildWindowResolver(history(), NOW) };
    // snapshot roas=9 (bueno), pero ventana de 5 días = 0.2 (malo)
    expect(evaluateCondition(ad(), { metric: "roas", op: "<", value: 1, windowDays: 5 }, ctx)).toBe(true);
    expect(evaluateCondition(ad(), { metric: "roas", op: "<", value: 1, windowDays: 0 }, ctx)).toBe(false);
  });
});
