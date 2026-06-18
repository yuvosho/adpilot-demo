import type {
  Ad,
  AdMetrics,
  AutomationRule,
  RuleCondition,
  RuleOperator,
} from "@/lib/types";

/**
 * Motor de evaluación de reglas de automatización (SPEC sección 6 / Milestone 3).
 *
 * Lógica pura y sin efectos: recibe un anuncio y una regla, devuelve si la regla
 * dispara y qué acción aplicar. La ejecución real (pausar/escalar vía Meta) la hace
 * el motor (cliente o el job server-side) usando este resultado.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Contexto de evaluación. Se pasa explícito (en vez de leer Date.now() adentro)
 * para que el evaluador sea PURO y testeable, y para no violar react-hooks/purity.
 */
export interface EvalContext {
  /** Momento de la evaluación, en ms (Date.now() calculado por el llamador). */
  now: number;
  /**
   * Métricas agregadas de los últimos `days` días para un anuncio, o null si no
   * hay histórico (entonces se cae al snapshot). Lo provee el motor server-side
   * desde la tabla de histórico diario; en el cliente suele ser undefined.
   */
  windowMetrics?: (ad: Ad, days: number) => AdMetrics | null;
}

/** Días que lleva encendido el anuncio (desde createdAt hasta ctx.now). */
function daysActive(ad: Ad, now: number): number {
  const created = Date.parse(ad.createdAt);
  if (!Number.isFinite(created)) return 0;
  return Math.max(0, Math.floor((now - created) / DAY_MS));
}

/** Resuelve qué métricas usar para una condición: snapshot o ventana de N días. */
function metricsFor(ad: Ad, condition: RuleCondition, ctx: EvalContext): AdMetrics {
  if (condition.windowDays > 0 && ctx.windowMetrics) {
    const windowed = ctx.windowMetrics(ad, condition.windowDays);
    if (windowed) return windowed;
  }
  return ad.metrics; // snapshot del período global
}

function getMetricValue(ad: Ad, condition: RuleCondition, ctx: EvalContext): number {
  if (condition.metric === "days_active") return daysActive(ad, ctx.now);
  const m = metricsFor(ad, condition, ctx);
  switch (condition.metric) {
    case "cpa":
      return m.cpa;
    case "roas":
      return m.roas;
    case "ctr":
      return m.ctr;
    case "spend":
      return m.spend;
    case "impressions":
      return m.impressions;
    case "frequency":
      return m.frequency ?? 0;
    default:
      return 0;
  }
}

export function compare(left: number, op: RuleOperator, right: number): boolean {
  switch (op) {
    case ">":
      return left > right;
    case ">=":
      return left >= right;
    case "<":
      return left < right;
    case "<=":
      return left <= right;
    case "==":
      return left === right;
  }
}

export function evaluateCondition(ad: Ad, condition: RuleCondition, ctx: EvalContext): boolean {
  return compare(getMetricValue(ad, condition, ctx), condition.op, condition.value);
}

export interface RuleEvaluation {
  matches: boolean;
  /** Resultado de cada condición individual, en orden, para auditoría. */
  conditionResults: boolean[];
}

/**
 * Evalúa todas las condiciones de la regla contra el anuncio combinándolas con
 * su operador lógico (AND/OR). Una regla deshabilitada nunca dispara.
 */
export function evaluateRule(ad: Ad, rule: AutomationRule, ctx: EvalContext): RuleEvaluation {
  const conditionResults = rule.conditions.map((c) => evaluateCondition(ad, c, ctx));

  // Guarda por antigüedad: si la regla mira ventanas de N días (la MÁS larga que
  // referencia), el anuncio tiene que llevar al menos N días encendido. Si es más
  // nuevo, la ventana no tiene datos completos y NO es justo actuar → la regla no
  // aplica sobre ese anuncio. (days_active no cuenta: mide antigüedad, no ventana.)
  const requiredAge = rule.conditions.reduce(
    (max, c) => (c.metric !== "days_active" && c.windowDays > max ? c.windowDays : max),
    0,
  );
  const tooYoung = requiredAge > 0 && daysActive(ad, ctx.now) < requiredAge;

  let matches: boolean;
  if (!rule.enabled || conditionResults.length === 0 || tooYoung) {
    matches = false;
  } else if (rule.logic === "AND") {
    matches = conditionResults.every(Boolean);
  } else {
    matches = conditionResults.some(Boolean);
  }

  return { matches, conditionResults };
}

export interface PlannedAction {
  adId: string;
  adName: string;
  ruleId: string;
  ruleName: string;
  actionType: AutomationRule["action"]["type"];
  /** Descripción legible de lo que se haría. */
  description: string;
  /** Nuevo presupuesto diario si la acción es "scale". */
  newDailyBudget?: number;
}

/**
 * Dada una regla y los anuncios de su cuenta, calcula las acciones que se
 * ejecutarían. Solo considera anuncios activos (no tiene sentido pausar uno
 * ya pausado). Esto es el "plan" — útil para el modo dry-run del SPEC.
 */
export function planActions(rule: AutomationRule, ads: Ad[], ctx: EvalContext): PlannedAction[] {
  const actions: PlannedAction[] = [];
  for (const ad of ads) {
    if (ad.adAccountId !== rule.adAccountId) continue;
    // Regla acotada a una campaña: solo sus anuncios (si no, toda la cuenta).
    if (rule.campaignId && ad.campaignId !== rule.campaignId) continue;
    if (ad.status !== "active") continue;

    const { matches } = evaluateRule(ad, rule, ctx);
    if (!matches) continue;

    if (rule.action.type === "pause") {
      actions.push({
        adId: ad.id,
        adName: ad.name,
        ruleId: rule.id,
        ruleName: rule.name,
        actionType: "pause",
        description: `Pausar "${ad.name}"`,
      });
    } else if (rule.action.type === "scale") {
      const pct = rule.action.budgetPct ?? 20;
      const newDailyBudget = Math.round(ad.dailyBudget * (1 + pct / 100));
      actions.push({
        adId: ad.id,
        adName: ad.name,
        ruleId: rule.id,
        ruleName: rule.name,
        actionType: "scale",
        description: `Escalar "${ad.name}" +${pct}% (${ad.dailyBudget} → ${newDailyBudget})`,
        newDailyBudget,
      });
    } else {
      actions.push({
        adId: ad.id,
        adName: ad.name,
        ruleId: rule.id,
        ruleName: rule.name,
        actionType: "notify",
        description: `Notificar sobre "${ad.name}"`,
      });
    }
  }
  return actions;
}
