import type { Ad, AdMetrics } from "@/lib/types";
import type { EvalContext } from "./evaluate";

/** Una fila de métricas de un día (componentes crudos para recomputar ratios). */
export interface DailyRow {
  day: string; // YYYY-MM-DD
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  revenue: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Fecha YYYY-MM-DD de hace `days` días respecto de `now` (en UTC). */
function cutoffDay(now: number, days: number): string {
  return new Date(now - days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Construye el resolver `windowMetrics` del motor: dada la tabla de histórico
 * diario por anuncio, agrega los últimos N días (suma spend/impr/clicks/compras/
 * revenue) y recompone ROAS/CPA/CTR de esa ventana. Devuelve null si no hay datos
 * en la ventana (el evaluador cae al snapshot).
 */
export function buildWindowResolver(
  byAd: Map<string, DailyRow[]>,
  now: number,
): NonNullable<EvalContext["windowMetrics"]> {
  return (ad: Ad, days: number): AdMetrics | null => {
    const rows = byAd.get(ad.metaAdId);
    if (!rows || rows.length === 0) return null;
    const since = cutoffDay(now, days);
    const inWindow = rows.filter((r) => r.day >= since);
    if (inWindow.length === 0) return null;

    let spend = 0, impressions = 0, clicks = 0, purchases = 0, revenue = 0;
    for (const r of inWindow) {
      spend += r.spend;
      impressions += r.impressions;
      clicks += r.clicks;
      purchases += r.purchases;
      revenue += r.revenue;
    }
    return {
      spend: Number(spend.toFixed(2)),
      impressions,
      clicks,
      purchases,
      ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
      cpa: purchases > 0 ? Number((spend / purchases).toFixed(2)) : 0,
      roas: spend > 0 ? Number((revenue / spend).toFixed(2)) : 0,
    };
  };
}
