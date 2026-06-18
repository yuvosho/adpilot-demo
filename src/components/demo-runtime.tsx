"use client";

import { useEffect } from "react";
import { useStore } from "@/lib/store";
import { isPeriod } from "@/lib/periods";

// Clave del localStorage viejo (datos de demo) — la limpiamos al entrar.
const OLD_DEMO_KEY = "adpilot-demo-v1";
// El piloto del cliente corre cada 5 min (sincroniza histórico + evalúa server-side).
// El verdadero 24/7 lo hace el scheduler del server, sin pestaña abierta.
const AUTOPILOT_MS = 5 * 60_000;

/**
 * Runtime de datos reales:
 * 1. Al entrar: limpia restos de demo, carga los datos de la base y dispara una
 *    sincronización con Meta (anuncios + métricas reales de los últimos 30 días).
 * 2. Piloto automático: cada 60s vuelve a sincronizar y corre el motor de reglas
 *    (el equivalente del job programado de producción).
 */
export function DemoRuntime({ children }: { children: React.ReactNode }) {
  const autopilot = useStore((s) => s.autopilot);

  useEffect(() => {
    try {
      localStorage.removeItem(OLD_DEMO_KEY);
      // Restaurar el período elegido por el usuario.
      const saved = localStorage.getItem("adpilot-period");
      if (saved && isPeriod(saved)) useStore.setState({ period: saved });
    } catch {
      // sin localStorage: nada que restaurar
    }
    const s = useStore.getState();
    // Carga rápida desde la base, y en paralelo sync real con Meta.
    s.refresh()
      .then(() => s.syncInsights(s.activeAccountId))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!autopilot) return;
    const id = setInterval(() => {
      const s = useStore.getState();
      s.syncInsights(s.activeAccountId)
        .then(() => s.runEngine(s.activeAccountId))
        .catch(() => {});
    }, AUTOPILOT_MS);
    return () => clearInterval(id);
  }, [autopilot]);

  return <>{children}</>;
}
