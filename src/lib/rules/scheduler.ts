import "server-only";
import * as data from "@/lib/data";
import * as meta from "@/lib/meta-api";
import { runRulesForUser } from "@/lib/rules/engine";

/**
 * Job 24/7 del motor de reglas. Corre dentro del proceso del server de Next
 * (arrancado desde instrumentation.ts), así que funciona sin que el usuario tenga
 * la pestaña abierta — mientras el contenedor de Railway esté vivo. Solo toca las
 * cuentas con piloto automático PERSISTENTE prendido (opt-in explícito).
 */

const TICK_MS = 30 * 60 * 1000; // cada 30 min
const FIRST_DELAY_MS = 90 * 1000; // esperar a que el server termine de arrancar

async function tick(): Promise<void> {
  try {
    const accounts = await data.dbAccountsWithAutomation();
    if (accounts.length === 0) return;
    // Agrupamos por usuario para sincronizar el snapshot una sola vez por usuario.
    const byUser = new Map<string, string[]>();
    for (const a of accounts) {
      const arr = byUser.get(a.userId) ?? [];
      arr.push(a.accountDbId);
      byUser.set(a.userId, arr);
    }
    for (const [userId, accs] of byUser) {
      await meta.syncMetricsAllAccounts(userId, "last_30d").catch(() => {});
      for (const accId of accs) {
        await runRulesForUser(userId, accId, { dryRun: false, syncDaily: true }).catch(() => {});
      }
    }
  } catch {
    // nunca tirar desde el scheduler: que el próximo tick lo reintente
  }
}

export function startEngineScheduler(): void {
  const g = globalThis as unknown as { __engineSchedulerStarted?: boolean };
  if (g.__engineSchedulerStarted) return; // evita doble arranque (HMR / multi-import)
  g.__engineSchedulerStarted = true;
  setTimeout(() => void tick(), FIRST_DELAY_MS);
  setInterval(() => void tick(), TICK_MS);
}
