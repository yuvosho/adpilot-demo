"use client";

import { Bell, ChevronDown, RefreshCw, LogOut, CalendarRange } from "lucide-react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { Badge } from "@/components/ui";
import { useState } from "react";
import { PERIODS, type PeriodValue } from "@/lib/periods";
import { MobileNav } from "@/components/mobile-nav";

export interface TopbarUser {
  name: string | null;
  email: string | null;
  image: string | null;
}

export function Topbar({ user }: { user?: TopbarUser }) {
  const accounts = useStore((s) => s.accounts);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const setActiveAccount = useStore((s) => s.setActiveAccount);
  const plan = useStore((s) => s.subscription.plan);
  const unread = useStore((s) => s.alerts.filter((a) => !a.read).length);
  const [openAlerts, setOpenAlerts] = useState(false);
  const [openUser, setOpenUser] = useState(false);
  const alerts = useStore((s) => s.alerts);
  const markAllRead = useStore((s) => s.markAllAlertsRead);
  const syncInsights = useStore((s) => s.syncInsights);
  const autopilot = useStore((s) => s.autopilot);
  const period = useStore((s) => s.period);
  const setPeriod = useStore((s) => s.setPeriod);
  const syncing = useStore((s) => s.syncing);

  const initial = (user?.name ?? user?.email ?? "?").trim().charAt(0).toUpperCase();

  async function handleSync() {
    await syncInsights(activeAccountId);
  }

  return (
    <header className="border-b bg-surface">
      <div className="flex h-16 items-center justify-between gap-2 px-3 md:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <MobileNav />
        <span className="hidden text-xs font-medium text-muted sm:inline">Cuenta publicitaria</span>
        {/* Selector de cuenta: en esta fila solo en desktop; en mobile va en la fila 2 de abajo. */}
        <div className="relative hidden min-w-0 sm:block">
          <select
            value={activeAccountId}
            onChange={(e) => setActiveAccount(e.target.value)}
            className="h-9 w-full cursor-pointer appearance-none truncate rounded-lg border bg-surface pl-3 pr-8 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {autopilot && (
          <Badge tone="success" className="hidden sm:inline-flex">
            ✈ Piloto automático
          </Badge>
        )}
        <Badge tone="primary" className="hidden capitalize sm:inline-flex">
          Plan {plan}
        </Badge>

        {/* Período de los datos */}
        <div className="relative hidden sm:block" title="Período del cual se extraen las métricas">
          <CalendarRange className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as PeriodValue)}
            disabled={syncing}
            className="h-9 cursor-pointer appearance-none rounded-lg border bg-surface pl-8 pr-7 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
          >
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </div>

        <button
          onClick={handleSync}
          disabled={syncing}
          title="Sincronizar anuncios y métricas reales desde Meta"
          className="flex h-11 w-11 items-center justify-center rounded-lg border bg-surface hover:bg-slate-50 disabled:opacity-60 sm:h-9 sm:w-9"
          aria-label="Sincronizar métricas"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin text-primary" : ""}`} />
        </button>
        <div className="relative">
          <button
            onClick={() => {
              setOpenAlerts((v) => !v);
            }}
            className="relative flex h-11 w-11 items-center justify-center rounded-lg border bg-surface hover:bg-zinc-50 sm:h-9 sm:w-9"
            aria-label="Alertas"
          >
            <Bell className="h-4 w-4" />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                {unread}
              </span>
            )}
          </button>
          {openAlerts && (
            <div className="absolute right-0 top-11 z-20 w-[min(20rem,calc(100vw_-_1.5rem))] rounded-xl border bg-surface p-2 shadow-lg">
              <div className="flex items-center justify-between px-2 py-1">
                <p className="text-sm font-semibold">Alertas</p>
                <button onClick={markAllRead} className="text-xs text-primary hover:underline">
                  Marcar leídas
                </button>
              </div>
              <div className="max-h-80 space-y-1 overflow-y-auto">
                {alerts.length === 0 && <p className="px-2 py-4 text-center text-sm text-muted">Sin alertas</p>}
                {alerts.map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-lg px-2 py-2 text-xs ${a.read ? "opacity-60" : "bg-zinc-50"}`}
                  >
                    <p className="font-medium text-foreground">{a.adName}</p>
                    <p className="text-muted">{a.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="relative">
          <button
            onClick={() => setOpenUser((v) => !v)}
            className="brand-gradient flex h-11 w-11 items-center justify-center overflow-hidden rounded-full text-sm font-bold text-white shadow-soft sm:h-9 sm:w-9"
            aria-label="Cuenta"
          >
            {user?.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.image} alt="" className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </button>
          {openUser && (
            <div className="absolute right-0 top-11 z-20 w-56 rounded-xl border bg-surface p-2 shadow-lg">
              <div className="px-2 py-1.5">
                <p className="truncate text-sm font-semibold">{user?.name ?? "Mi cuenta"}</p>
                {user?.email && <p className="truncate text-xs text-muted">{user.email}</p>}
              </div>
              <div className="mt-1 border-t pt-1">
                <Link
                  href="/"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-danger hover:bg-danger-soft"
                >
                  <LogOut className="h-4 w-4" /> Salir de la demo
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Fila 2 (solo mobile): selector de cuenta + selector de período de fechas */}
      <div className="flex items-center gap-2 border-t px-3 pb-2 pt-2 sm:hidden">
        <div className="relative min-w-0 flex-1">
          <select
            value={activeAccountId}
            onChange={(e) => setActiveAccount(e.target.value)}
            className="h-11 w-full cursor-pointer appearance-none truncate rounded-lg border bg-surface pl-3 pr-8 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            aria-label="Cuenta publicitaria"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </div>
        <div className="relative min-w-0 flex-1" title="Período del cual se extraen las métricas">
          <CalendarRange className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as PeriodValue)}
            disabled={syncing}
            className="h-11 w-full cursor-pointer appearance-none truncate rounded-lg border bg-surface pl-8 pr-7 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
            aria-label="Período de fechas"
          >
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </div>
      </div>
    </header>
  );
}
