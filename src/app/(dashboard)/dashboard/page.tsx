"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { getMonthPacing } from "@/app/actions";
import { aggregate } from "@/lib/analytics";
import { formatCurrency, formatNumber, formatPct, cn } from "@/lib/utils";
import { PageHeader } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle, Badge, Button } from "@/components/ui";
import { ArrowUpRight, Workflow, Target, TrendingDown, CircleAlert } from "lucide-react";
import { periodLabel } from "@/lib/periods";

// ---- Semáforo KPI vs. objetivo ----
function KpiCard({
  label,
  value,
  goal,
  hint,
}: {
  label: string;
  value: string;
  /** true = bien (verde), false = mal (rojo), null = sin objetivo (neutro). */
  goal: boolean | null;
  hint?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius)] border bg-surface p-5 shadow-soft",
        goal === true && "border-success/40",
        goal === false && "border-danger/40",
      )}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        {goal !== null && (
          <span
            className={cn(
              "h-2.5 w-2.5 rounded-full",
              goal ? "bg-success" : "bg-danger",
            )}
            title={goal ? "Dentro del objetivo" : "Fuera del objetivo"}
          />
        )}
      </div>
      <p
        className={cn(
          "mt-2 text-2xl font-bold tabular-nums",
          goal === true && "text-success",
          goal === false && "text-danger",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const accounts = useStore((s) => s.accounts);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const ads = useStore((s) => s.ads);
  const executions = useStore((s) => s.executions);
  const alerts = useStore((s) => s.alerts);
  const period = useStore((s) => s.period);

  const account = accounts.find((a) => a.id === activeAccountId)!;
  const accountAds = useMemo(
    () => ads.filter((a) => a.adAccountId === activeAccountId),
    [ads, activeAccountId],
  );
  const agg = useMemo(() => aggregate(accountAds), [accountAds]);
  const accountExecutions = executions.filter((e) => accountAds.some((a) => a.id === e.adId));

  // Pacing: gasto del mes vs. presupuesto mensual.
  const [monthSpend, setMonthSpend] = useState<number | null>(null);
  useEffect(() => {
    if (!activeAccountId) return;
    let alive = true;
    getMonthPacing(activeAccountId)
      .then((r) => alive && setMonthSpend(r.monthSpend))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeAccountId]);

  const hasGoals = !!(account?.targetCpa || account?.targetRoas || account?.monthlyBudget);
  const cpaOk = account?.targetCpa && agg.purchases > 0 ? agg.cpa <= account.targetCpa : null;
  const roasOk = account?.targetRoas && agg.spend > 0 ? agg.roas >= account.targetRoas : null;

  // Pacing esperado: fracción del mes transcurrida.
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthProgress = now.getDate() / daysInMonth;
  const budget = account?.monthlyBudget ?? null;
  const pacingPct = budget && monthSpend !== null ? monthSpend / budget : null;
  const pacingState =
    pacingPct === null
      ? null
      : pacingPct > monthProgress * 1.15
        ? { tone: "danger" as const, label: "Acelerado" }
        : pacingPct < monthProgress * 0.7
          ? { tone: "warning" as const, label: "Atrasado" }
          : { tone: "success" as const, label: "En ritmo" };

  // Embudo (blueprint 2.3): clics link → LPV → ATC → IC → Compras.
  const funnel = useMemo(() => {
    const sum = (get: (m: NonNullable<typeof accountAds[number]["metrics"]>) => number) =>
      accountAds.reduce((acc, a) => acc + get(a.metrics), 0);
    return {
      impressions: agg.impressions,
      linkClicks: sum((m) => m.linkClicks ?? 0),
      lpv: sum((m) => m.lpv ?? 0),
      atc: sum((m) => m.atc ?? 0),
      ic: sum((m) => m.ic ?? 0),
      purchases: agg.purchases,
    };
  }, [accountAds, agg]);

  // Diagnóstico por ratios (reglas 2.3 del blueprint).
  const diagnosis = useMemo(() => {
    if (funnel.impressions < 1000) return null;
    const ctrLink = funnel.impressions > 0 ? (funnel.linkClicks / funnel.impressions) * 100 : 0;
    const atcRate = funnel.lpv > 0 ? (funnel.atc / funnel.lpv) * 100 : 0;
    const icToPurchase = funnel.ic > 0 ? (funnel.purchases / funnel.ic) * 100 : 0;
    const lpvRatio = funnel.linkClicks > 0 ? (funnel.lpv / funnel.linkClicks) * 100 : 0;

    if (funnel.linkClicks > 50 && lpvRatio < 70)
      return `Solo el ${lpvRatio.toFixed(0)}% de los clics llega a la landing (sano: >70%): landing lenta o clics accidentales.`;
    if (ctrLink >= 1.5 && funnel.lpv > 50 && atcRate < 5)
      return `CTR link bueno (${ctrLink.toFixed(2)}%) pero pocos agregan al carrito (${atcRate.toFixed(1)}%): el problema parece estar en la landing u oferta.`;
    if (funnel.atc > 20 && icToPurchase < 20)
      return `Muchos inician el checkout pero pocos compran (${icToPurchase.toFixed(0)}%): revisá fricción en el checkout (envío, formulario).`;
    if (ctrLink < 1 && funnel.impressions > 10000)
      return `CTR link bajo (${ctrLink.toFixed(2)}%): el problema parece estar en la creatividad o el ángulo.`;
    return null;
  }, [funnel]);

  const steps = [
    { label: "Impresiones", value: funnel.impressions },
    { label: "Clics link", value: funnel.linkClicks },
    { label: "Landing", value: funnel.lpv },
    { label: "Carrito", value: funnel.atc },
    { label: "Checkout", value: funnel.ic },
    { label: "Compras", value: funnel.purchases },
  ];

  return (
    <div>
      <PageHeader
        title="Resumen"
        subtitle={`${account.name} · datos de: ${periodLabel(period).toLowerCase()}`}
        actions={
          <Link href="/upload">
            <Button>
              Crear anuncios <ArrowUpRight className="h-4 w-4" />
            </Button>
          </Link>
        }
      />

      {!hasGoals && (
        <Link
          href="/settings"
          className="mb-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft px-4 py-3 text-sm text-primary hover:brightness-95"
        >
          <Target className="h-4 w-4 shrink-0" />
          Definí tus objetivos (CPA/ROAS objetivo y presupuesto mensual) para activar los
          semáforos, el pacing y las alertas automáticas →
        </Link>
      )}

      {/* KPIs vs. objetivo */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Inversión"
          value={formatCurrency(agg.spend, account.currency)}
          goal={null}
          hint={`${accountAds.length} anuncios · ${agg.activeAds} activos`}
        />
        <KpiCard
          label="ROAS"
          value={agg.spend > 0 ? `${agg.roas.toFixed(2)}x` : "—"}
          goal={roasOk}
          hint={account?.targetRoas ? `objetivo ≥ ${account.targetRoas}x` : "sin objetivo definido"}
        />
        <KpiCard
          label="CPA"
          value={agg.purchases > 0 ? formatCurrency(agg.cpa, account.currency) : "—"}
          goal={cpaOk}
          hint={
            account?.targetCpa
              ? `objetivo ≤ ${formatCurrency(account.targetCpa, account.currency)}`
              : "sin objetivo definido"
          }
        />
        <KpiCard
          label="Compras"
          value={formatNumber(agg.purchases)}
          goal={null}
          hint={`CTR ${formatPct(agg.ctr)}`}
        />
      </div>

      {/* Pacing de presupuesto */}
      <Card className="mt-6">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Pacing del mes</CardTitle>
          {pacingState && <Badge tone={pacingState.tone}>{pacingState.label}</Badge>}
        </CardHeader>
        <CardContent>
          {budget === null ? (
            <p className="text-sm text-muted">
              Definí el presupuesto mensual en{" "}
              <Link href="/settings" className="text-primary hover:underline">
                Objetivos
              </Link>{" "}
              para ver el pacing.
            </p>
          ) : monthSpend === null ? (
            <p className="text-sm text-muted">Calculando gasto del mes…</p>
          ) : (
            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span>
                  <b>{formatCurrency(monthSpend, account.currency)}</b> gastados de{" "}
                  {formatCurrency(budget, account.currency)}
                </span>
                <span className="text-muted">
                  día {now.getDate()} de {daysInMonth} ({Math.round(monthProgress * 100)}% del mes)
                </span>
              </div>
              <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={cn(
                    "h-full rounded-full",
                    pacingState?.tone === "danger"
                      ? "bg-danger"
                      : pacingState?.tone === "warning"
                        ? "bg-warning"
                        : "brand-gradient",
                  )}
                  style={{ width: `${Math.min(100, (pacingPct ?? 0) * 100)}%` }}
                />
                {/* Marcador del ritmo esperado */}
                <div
                  className="absolute top-0 h-full w-0.5 bg-foreground/50"
                  style={{ left: `${monthProgress * 100}%` }}
                  title="Ritmo esperado a hoy"
                />
              </div>
              <p className="mt-1.5 text-xs text-muted">
                Proyección a fin de mes:{" "}
                <b>{formatCurrency(monthSpend / monthProgress, account.currency)}</b>
                {pacingState?.tone === "danger" && " — vas a pasarte del presupuesto a este ritmo."}
                {pacingState?.tone === "warning" && " — estás gastando menos de lo planificado."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Embudo + diagnóstico */}
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Embudo de conversión</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            {steps.map((s, i) => {
              const prev = i > 0 ? steps[i - 1].value : null;
              const rate = prev && prev > 0 ? (s.value / prev) * 100 : null;
              return (
                <div key={s.label} className="rounded-xl border bg-slate-50/60 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-soft">
                    {s.label}
                  </p>
                  <p className="mt-1 text-lg font-bold tabular-nums">{formatNumber(s.value)}</p>
                  {rate !== null && (
                    <p className={cn("text-[11px]", rate < 5 ? "text-danger" : "text-muted")}>
                      {rate >= 10 ? rate.toFixed(0) : rate.toFixed(1)}% del paso anterior
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {diagnosis && (
            <div className="mt-4 flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <b>Diagnóstico:</b> {diagnosis}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Top anuncios + actividad */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="min-w-0">Mejores anuncios por ROAS</CardTitle>
            <Link href="/ads" className="-mr-2 shrink-0 rounded px-2 py-1 text-sm text-primary hover:underline">
              Ver todos
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {[...accountAds]
              .filter((a) => a.metrics.spend > 0)
              .sort((a, b) => b.metrics.roas - a.metrics.roas)
              .slice(0, 5)
              .map((ad) => (
                <div key={ad.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {ad.thumbnailUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ad.thumbnailUrl}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-lg object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{ad.name}</p>
                      <p className="truncate text-xs text-muted">{ad.campaignName}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-sm">
                    <span className="text-muted">{formatCurrency(ad.metrics.spend, account.currency)}</span>
                    <Badge tone={ad.metrics.roas >= (account?.targetRoas ?? 2) ? "success" : "danger"}>
                      {ad.metrics.roas.toFixed(1)}x
                    </Badge>
                  </div>
                </div>
              ))}
            {accountAds.filter((a) => a.metrics.spend > 0).length === 0 && (
              <p className="py-6 text-center text-sm text-muted">Sin anuncios con inversión en este período.</p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Alertas recientes</CardTitle>
              <TrendingDown className="h-4 w-4 text-muted" />
            </CardHeader>
            <CardContent className="space-y-2.5">
              {alerts.slice(0, 4).map((al) => (
                <div key={al.id} className="text-sm">
                  <p className="font-medium">{al.adName || "Cuenta"}</p>
                  <p className="text-xs text-muted">{al.message}</p>
                </div>
              ))}
              {alerts.length === 0 && (
                <p className="py-4 text-center text-sm text-muted">Sin alertas. Todo en orden ✓</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Automatización</CardTitle>
              <Workflow className="h-4 w-4 text-muted" />
            </CardHeader>
            <CardContent className="space-y-2.5">
              {accountExecutions.slice(0, 3).map((e) => (
                <div key={e.id} className="text-sm">
                  <p className="font-medium">{e.actionTaken}</p>
                  <p className="text-xs text-muted">{e.ruleName}</p>
                </div>
              ))}
              {accountExecutions.length === 0 && (
                <p className="py-4 text-center text-sm text-muted">
                  Sin ejecuciones.{" "}
                  <Link href="/rules" className="text-primary hover:underline">
                    Configurá reglas
                  </Link>
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
