import "server-only";
import * as data from "@/lib/data";
import * as meta from "@/lib/meta-api";
import { planActions, evaluateRule } from "@/lib/rules/evaluate";
import { buildWindowResolver } from "@/lib/rules/window";
import type { RuleExecution } from "@/lib/types";

/**
 * Motor de reglas SERVER-SIDE. A diferencia del orquestador viejo (que vivía en el
 * store del cliente), este corre en el servidor, evalúa con VENTANAS REALES (a
 * partir del histórico diario) y ejecuta pausas/escalados en Meta. Lo usan tanto
 * la UI (botones / piloto del cliente) como el job 24/7 (scheduler).
 */

export interface EngineRunResult {
  executions: Omit<RuleExecution, "id">[];
  error?: string;
}

/** Sincroniza el histórico diario de una cuenta (1 llamada; no rompe si falla). */
async function syncDailyHistory(userId: string, token: string, metaAccountId: string): Promise<void> {
  try {
    const rows = await meta.fetchDailyInsights(token, metaAccountId);
    if (rows.length) await data.dbUpsertDailyMetrics(userId, rows);
  } catch {
    // el histórico es "nice to have"; si Meta falla, el motor cae al snapshot
  }
}

function conditionDetail(rule: import("@/lib/types").AutomationRule, conditionResults: boolean[]): string {
  return rule.conditions
    .map((c, i) => {
      const win = c.metric === "days_active" || c.windowDays === 0 ? "" : ` (${c.windowDays}d)`;
      return `${c.metric}${win} ${c.op} ${c.value} → ${conditionResults[i] ? "✓" : "✗"}`;
    })
    .join(`  ${rule.logic}  `);
}

/**
 * Corre las reglas de UNA cuenta de un usuario. Si `syncDaily`, refresca el
 * histórico diario antes de evaluar. Ejecuta de verdad salvo `dryRun`.
 */
export async function runRulesForUser(
  userId: string,
  accountDbId: string,
  opts: { dryRun?: boolean; now?: number; syncDaily?: boolean } = {},
): Promise<EngineRunResult> {
  const dryRun = opts.dryRun ?? false;
  const now = opts.now ?? Date.now();

  const token = await meta.getMetaToken(userId);
  if (!token) return { executions: [], error: "Sin conexión con Meta" };
  const acc = await data.dbGetAdAccount(userId, accountDbId);
  if (!acc) return { executions: [], error: "Cuenta no encontrada" };

  if (opts.syncDaily) await syncDailyHistory(userId, token, acc.metaAccountId);

  const userData = await data.loadUserData(userId);
  const byAd = await data.dbGetDailyMetrics(userId).catch(() => new Map());
  const ctx = { now, windowMetrics: buildWindowResolver(byAd, now) };

  const rules = userData.rules.filter((r) => r.adAccountId === accountDbId && r.enabled);
  let ads = userData.ads.filter((a) => a.adAccountId === accountDbId);
  const executions: Omit<RuleExecution, "id">[] = [];

  for (const rule of rules) {
    for (const action of planActions(rule, ads, ctx)) {
      const ad = ads.find((a) => a.id === action.adId);
      if (!ad) continue;
      const { conditionResults } = evaluateRule(ad, rule, ctx);

      let result: RuleExecution["result"] = dryRun ? "dry-run" : "success";
      if (!dryRun) {
        try {
          if (action.actionType === "pause" && ad.metaAdId) {
            await meta.setRealAdStatus(token, ad.metaAdId, "PAUSED");
            await data.dbSetAdStatus(userId, ad.id, "paused");
            ads = ads.map((a) => (a.id === ad.id ? { ...a, status: "paused" } : a));
          } else if (action.actionType === "scale" && action.newDailyBudget && ad.adsetId) {
            await meta.setRealAdSetBudget(token, ad.adsetId, action.newDailyBudget);
            await data.dbSetAdBudget(userId, ad.id, action.newDailyBudget);
            ads = ads.map((a) => (a.id === ad.id ? { ...a, dailyBudget: action.newDailyBudget! } : a));
          }
        } catch {
          result = "error";
        }
      }

      executions.push({
        ruleId: rule.id,
        ruleName: rule.name,
        adId: ad.id,
        adName: ad.name,
        triggeredAt: new Date(now).toISOString(),
        actionTaken: dryRun ? `[DRY-RUN] ${action.description}` : action.description,
        result,
        details: conditionDetail(rule, conditionResults),
      });
    }
  }

  if (!dryRun && executions.length > 0) {
    await data.dbInsertExecutions(userId, executions).catch(() => {});
  }
  return { executions };
}
