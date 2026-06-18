"use client";

import { useMemo } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { useStore } from "@/lib/store";
import { aggregate, buildTimeSeries } from "@/lib/analytics";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { PageHeader, StatCard } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle, Badge } from "@/components/ui";
import { ScheduledPanel } from "@/components/scheduled-panel";
import { periodLabel } from "@/lib/periods";

/** Formatea el eje Y en miles (32400 → "32k") para que no se corte. */
function kFmt(v: number) {
  if (Math.abs(v) >= 1000) return `${Math.round(v / 1000)}k`;
  return `${v}`;
}

export default function AnalyticsPage() {
  const ads = useStore((s) => s.ads);
  const accounts = useStore((s) => s.accounts);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const period = useStore((s) => s.period);
  const account = accounts.find((a) => a.id === activeAccountId)!;

  const accountAds = useMemo(
    () => ads.filter((a) => a.adAccountId === activeAccountId),
    [ads, activeAccountId],
  );
  const agg = useMemo(() => aggregate(accountAds), [accountAds]);
  const series = useMemo(() => buildTimeSeries(accountAds), [accountAds]);

  // Breakdown por campaña
  const byCampaign = useMemo(() => {
    const map = new Map<string, typeof accountAds>();
    for (const ad of accountAds) {
      const arr = map.get(ad.campaignName) ?? [];
      arr.push(ad);
      map.set(ad.campaignName, arr);
    }
    return [...map.entries()].map(([name, list]) => ({ name, ...aggregate(list) }));
  }, [accountAds]);

  const cur = account.currency;

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle={`${account.name} · datos de: ${periodLabel(period).toLowerCase()}`}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Inversión" value={formatCurrency(agg.spend, cur)} />
        <StatCard label="Ingresos atribuidos" value={formatCurrency(agg.revenue, cur)} tone="success" />
        <StatCard label="ROAS" value={`${agg.roas.toFixed(2)}x`} tone={agg.roas >= 2 ? "success" : "danger"} />
        <StatCard label="Compras" value={formatNumber(agg.purchases)} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              Inversión vs. Ingresos — {periodLabel(period).toLowerCase()}{" "}
              <span className="text-xs font-normal text-muted">(distribución estimada)</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={series} margin={{ left: -10, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="spend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16a34a" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#16a34a" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#9ca3af" interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} stroke="#9ca3af" width={44} tickFormatter={kFmt} />
                <Tooltip formatter={(v) => formatCurrency(Number(v), cur)} />
                <Area type="monotone" dataKey="revenue" stroke="#16a34a" fill="url(#rev)" strokeWidth={2} name="Ingresos" />
                <Area type="monotone" dataKey="spend" stroke="#4f46e5" fill="url(#spend)" strokeWidth={2} name="Inversión" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>ROAS por día</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={series} margin={{ left: -10, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#9ca3af" interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} stroke="#9ca3af" width={36} />
                <Tooltip formatter={(v) => `${v}x`} />
                <Line type="monotone" dataKey="roas" stroke="#0ea5e9" strokeWidth={2.5} dot={false} name="ROAS" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader>
            <CardTitle>Inversión por campaña</CardTitle>
          </CardHeader>
          <CardContent>
            {/* El gráfico de barras se oculta en mobile (los nombres de campaña se solapan);
                en su lugar queda la lista de abajo, que es más legible en pantalla angosta. */}
            <div className="hidden sm:block">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={byCampaign} margin={{ left: -10, right: 8, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#9ca3af" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#9ca3af" width={44} tickFormatter={kFmt} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v), cur)} />
                  <Bar dataKey="spend" fill="#4f46e5" radius={[6, 6, 0, 0]} name="Inversión" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 sm:mt-3">
              {byCampaign.map((c) => (
                <div key={c.name} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-muted">{c.name}</span>
                  <Badge tone={c.roas >= 2 ? "success" : "danger"} className="shrink-0">{c.roas.toFixed(1)}x ROAS</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <ScheduledPanel />
      </div>
    </div>
  );
}
