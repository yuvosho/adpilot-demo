import type { Ad } from "@/lib/types";

export interface Aggregates {
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  revenue: number;
  ctr: number;
  cpa: number;
  roas: number;
  activeAds: number;
  pausedAds: number;
}

/** Agrega métricas de un conjunto de anuncios (ponderado, no promedio simple). */
export function aggregate(ads: Ad[]): Aggregates {
  const spend = sum(ads, (a) => a.metrics.spend);
  const impressions = sum(ads, (a) => a.metrics.impressions);
  const clicks = sum(ads, (a) => a.metrics.clicks);
  const purchases = sum(ads, (a) => a.metrics.purchases);
  const revenue = sum(ads, (a) => a.metrics.spend * a.metrics.roas);

  return {
    spend,
    impressions,
    clicks,
    purchases,
    revenue,
    ctr: impressions > 0 ? (clicks / impressions) * 100 : 0,
    cpa: purchases > 0 ? spend / purchases : 0,
    roas: spend > 0 ? revenue / spend : 0,
    activeAds: ads.filter((a) => a.status === "active").length,
    pausedAds: ads.filter((a) => a.status === "paused").length,
  };
}

function sum<T>(items: T[], get: (item: T) => number): number {
  return items.reduce((acc, item) => acc + get(item), 0);
}

/** Serie temporal simulada (últimos N días) derivada del spend total, para los gráficos. */
export function buildTimeSeries(ads: Ad[], days = 14) {
  const totalSpend = sum(ads, (a) => a.metrics.spend);
  const totalRevenue = sum(ads, (a) => a.metrics.spend * a.metrics.roas);
  const dailySpend = totalSpend / days;
  const dailyRevenue = totalRevenue / days;

  // Variación determinística (sin Math.random) para que los gráficos sean estables.
  return Array.from({ length: days }, (_, i) => {
    const wave = 1 + 0.25 * Math.sin((i / days) * Math.PI * 2);
    const day = i + 1;
    const spend = Math.round(dailySpend * wave);
    const revenue = Math.round(dailyRevenue * wave * (1 + 0.05 * Math.cos(i)));
    return {
      day: `D${day}`,
      spend,
      revenue,
      roas: spend > 0 ? Number((revenue / spend).toFixed(2)) : 0,
    };
  });
}
