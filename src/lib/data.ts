import "server-only";
import { query } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import type {
  Ad,
  AdAccount,
  Alert,
  AutomationRule,
  DriveConnection,
  Product,
  RuleExecution,
  ScheduledChange,
  Subscription,
} from "@/lib/types";
import type { DailyRow } from "@/lib/rules/window";

/**
 * Capa de datos real (Postgres). Todo filtra por user_id: cada usuario solo ve
 * lo suyo. Reemplaza a los datos sembrados de la demo.
 */

// ---------- mappers (snake_case DB -> camelCase TS) ----------
/* eslint-disable @typescript-eslint/no-explicit-any */
function iso(v: any): string {
  if (!v) return "";
  return v instanceof Date ? v.toISOString() : String(v);
}
function num(v: any): number | null {
  return v === null || v === undefined ? null : Number(v);
}
function mapAccount(r: any): AdAccount {
  return {
    id: r.id,
    metaAccountId: r.meta_account_id,
    name: r.name,
    currency: r.currency,
    status: r.status,
    tokenExpiresAt: iso(r.token_expires_at),
    monthlyBudget: num(r.monthly_budget),
    targetCpa: num(r.target_cpa),
    targetRoas: num(r.target_roas),
    marginPct: num(r.margin_pct),
    aov: num(r.aov),
    automationEnabled: !!r.automation_enabled,
  };
}
function mapProduct(r: any): Product {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? "",
    copyTemplate: r.copy_template,
    defaultCta: r.default_cta,
    variables: r.variables ?? {},
    link: r.link ?? null,
  };
}
function mapAd(r: any): Ad {
  return {
    id: r.id,
    adAccountId: r.ad_account_id,
    campaignId: r.campaign_id ?? "",
    campaignName: r.campaign_name ?? "",
    adsetId: r.adset_id ?? "",
    adsetName: r.adset_name ?? "",
    videoId: r.video_id ?? "",
    productId: r.product_id ?? "",
    metaAdId: r.meta_ad_id ?? "",
    name: r.name,
    copy: r.copy ?? "",
    status: r.status,
    createdAt: iso(r.created_at),
    dailyBudget: Number(r.daily_budget),
    metrics: r.metrics ?? { spend: 0, impressions: 0, clicks: 0, ctr: 0, cpa: 0, roas: 0, purchases: 0 },
    thumbnailUrl: r.thumbnail_url ?? null,
    videoUrl: r.video_source ?? null,
    learningStatus: r.learning_status ?? null,
  };
}
function mapRule(r: any): AutomationRule {
  return {
    id: r.id,
    adAccountId: r.ad_account_id,
    name: r.name,
    enabled: r.enabled,
    logic: r.logic,
    // Compat: reglas viejas guardaban `window` cosmético (last_1d/3d/7d, que el
    // motor ignoraba = snapshot). Las normalizamos a windowDays: 0 para preservar
    // exactamente su comportamiento actual; las nuevas usan windowDays real.
    conditions: (r.conditions ?? []).map((c: any) => ({
      metric: c.metric,
      op: c.op,
      value: c.value,
      windowDays: typeof c.windowDays === "number" ? c.windowDays : 0,
    })),
    action: r.action,
    schedule: r.schedule,
    createdAt: iso(r.created_at),
    campaignId: r.campaign_id ?? null,
    campaignName: r.campaign_name ?? null,
  };
}
function mapExecution(r: any): RuleExecution {
  return {
    id: r.id,
    ruleId: r.rule_id ?? "",
    ruleName: r.details?.ruleName ?? "",
    adId: r.ad_id ?? "",
    adName: r.details?.adName ?? "",
    triggeredAt: iso(r.triggered_at),
    actionTaken: r.action_taken ?? "",
    result: r.result,
    details: r.details?.text ?? "",
  };
}
function mapScheduled(r: any): ScheduledChange {
  return {
    id: r.id,
    targetType: r.target_type,
    targetId: r.target_id,
    targetName: r.change?.targetName ?? "",
    changeType: r.change?.changeType,
    budget: r.change?.budget,
    runAt: iso(r.run_at),
    status: r.status,
  };
}
function mapAlert(r: any): Alert {
  return {
    id: r.id,
    adId: r.ad_id ?? "",
    adName: r.threshold?.adName ?? "",
    type: r.type,
    message: r.message,
    createdAt: iso(r.created_at),
    read: r.read,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------- carga completa ----------
export interface UserData {
  accounts: AdAccount[];
  drive: DriveConnection;
  products: Product[];
  ads: Ad[];
  rules: AutomationRule[];
  executions: RuleExecution[];
  scheduled: ScheduledChange[];
  alerts: Alert[];
  subscription: Subscription;
}

export async function loadUserData(userId: string): Promise<UserData> {
  const [accounts, products, ads, rules, executions, scheduled, alerts, sub, google] =
    await Promise.all([
      query(`select * from ad_accounts where user_id=$1 order by name`, [userId]),
      query(`select * from products where user_id=$1 order by created_at`, [userId]),
      query(`select * from ads where user_id=$1 order by created_at desc`, [userId]),
      query(`select * from automation_rules where user_id=$1 order by created_at`, [userId]),
      query(`select * from rule_executions where user_id=$1 order by triggered_at desc limit 100`, [userId]),
      query(`select * from scheduled_changes where user_id=$1 order by run_at`, [userId]),
      query(`select * from alerts where user_id=$1 order by created_at desc limit 100`, [userId]),
      query(`select * from subscriptions where user_id=$1 limit 1`, [userId]),
      query(`select "providerAccountId", expires_at, scope from accounts where "userId"=$1 and provider='google' limit 1`, [userId]),
    ]);

  const subscription: Subscription = sub.rows[0]
    ? {
        plan: sub.rows[0].plan,
        status: sub.rows[0].status === "none" ? "none" : sub.rows[0].status,
        currentPeriodEnd: sub.rows[0].current_period_end
          ? iso(sub.rows[0].current_period_end)
          : null,
      }
    : { plan: "starter", status: "none", currentPeriodEnd: null };

  const drive: DriveConnection = google.rows[0]
    ? {
        connected: true,
        googleEmail: null, // el email vive en users; no lo exponemos acá
        expiresAt: google.rows[0].expires_at
          ? new Date(google.rows[0].expires_at * 1000).toISOString()
          : null,
      }
    : { connected: false, googleEmail: null, expiresAt: null };

  return {
    accounts: accounts.rows.map(mapAccount),
    drive,
    products: products.rows.map(mapProduct),
    ads: ads.rows.map(mapAd),
    rules: rules.rows.map(mapRule),
    executions: executions.rows.map(mapExecution),
    scheduled: scheduled.rows.map(mapScheduled),
    alerts: alerts.rows.map(mapAlert),
    subscription,
  };
}

// ---------- productos ----------
export async function dbCreateProduct(userId: string, p: Omit<Product, "id">): Promise<Product> {
  const { rows } = await query(
    `insert into products (user_id, name, description, copy_template, default_cta, variables, link)
     values ($1,$2,$3,$4,$5,$6,$7) returning *`,
    [userId, p.name, p.description, p.copyTemplate, p.defaultCta, JSON.stringify(p.variables), p.link || null],
  );
  return mapProduct(rows[0]);
}
export async function dbUpdateProduct(userId: string, id: string, p: Omit<Product, "id">): Promise<void> {
  await query(
    `update products set name=$1, description=$2, copy_template=$3, default_cta=$4, variables=$5, link=$6
     where id=$7 and user_id=$8`,
    [p.name, p.description, p.copyTemplate, p.defaultCta, JSON.stringify(p.variables), p.link || null, id, userId],
  );
}
export async function dbDeleteProduct(userId: string, id: string): Promise<void> {
  await query(`delete from products where id=$1 and user_id=$2`, [id, userId]);
}

// ---------- reglas ----------
export async function dbCreateRule(
  userId: string,
  r: Omit<AutomationRule, "id" | "createdAt">,
): Promise<AutomationRule> {
  const { rows } = await query(
    `insert into automation_rules (user_id, ad_account_id, name, enabled, logic, conditions, action, schedule, campaign_id, campaign_name)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
    [userId, r.adAccountId, r.name, r.enabled, r.logic, JSON.stringify(r.conditions), JSON.stringify(r.action), r.schedule, r.campaignId ?? null, r.campaignName ?? null],
  );
  return mapRule(rows[0]);
}
export async function dbToggleRule(userId: string, id: string): Promise<void> {
  await query(`update automation_rules set enabled = not enabled where id=$1 and user_id=$2`, [id, userId]);
}
export async function dbDeleteRule(userId: string, id: string): Promise<void> {
  await query(`delete from automation_rules where id=$1 and user_id=$2`, [id, userId]);
}

// ---------- anuncios ----------
export async function dbSetAdStatus(userId: string, id: string, status: Ad["status"]): Promise<void> {
  await query(`update ads set status=$1 where id=$2 and user_id=$3`, [status, id, userId]);
}
export async function dbRenameAd(userId: string, id: string, name: string): Promise<void> {
  await query(`update ads set name=$1 where id=$2 and user_id=$3`, [name, id, userId]);
}
export async function dbDeleteAd(userId: string, id: string): Promise<void> {
  await query(`delete from ads where id=$1 and user_id=$2`, [id, userId]);
}
export async function dbSetAdBudget(userId: string, id: string, budget: number): Promise<void> {
  await query(`update ads set daily_budget=$1 where id=$2 and user_id=$3`, [budget, id, userId]);
}

// ---------- cuentas ----------
export async function dbSetAccountStatus(userId: string, id: string, status: AdAccount["status"]): Promise<void> {
  await query(`update ad_accounts set status=$1 where id=$2 and user_id=$3`, [status, id, userId]);
}

/** Guarda los objetivos del negocio de una cuenta (M1 del blueprint). */
export async function dbUpdateAccountGoals(
  userId: string,
  id: string,
  g: import("@/lib/types").AccountGoals,
): Promise<void> {
  await query(
    `update ad_accounts
        set monthly_budget=$1, target_cpa=$2, target_roas=$3, margin_pct=$4, aov=$5
      where id=$6 and user_id=$7`,
    [g.monthlyBudget, g.targetCpa, g.targetRoas, g.marginPct, g.aov, id, userId],
  );
}

// ---------- alertas ----------
export async function dbMarkAlertRead(userId: string, id: string): Promise<void> {
  await query(`update alerts set read=true where id=$1 and user_id=$2`, [id, userId]);
}
export async function dbMarkAllAlertsRead(userId: string): Promise<void> {
  await query(`update alerts set read=true where user_id=$1`, [userId]);
}

// ---------- suscripción ----------
export async function dbSetPlan(userId: string, plan: Subscription["plan"]): Promise<void> {
  const upd = await query(
    `update subscriptions set plan=$1, status='active' where user_id=$2`,
    [plan, userId],
  );
  if (upd.rowCount === 0) {
    await query(`insert into subscriptions (user_id, plan, status) values ($1,$2,'active')`, [
      userId,
      plan,
    ]);
  }
}

/** Inserta anuncios creados (devuelve los creados con su id real). */
export async function dbCreateAds(
  userId: string,
  ads: Omit<Ad, "id">[],
): Promise<Ad[]> {
  const created: Ad[] = [];
  for (const a of ads) {
    const { rows } = await query(
      `insert into ads (user_id, ad_account_id, campaign_id, campaign_name, adset_id, adset_name,
                        video_id, product_id, meta_ad_id, name, copy, status, daily_budget, metrics,
                        thumbnail_url, video_source)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning *`,
      [
        userId, a.adAccountId, a.campaignId, a.campaignName, a.adsetId, a.adsetName,
        null, a.productId || null, a.metaAdId, a.name, a.copy, a.status,
        a.dailyBudget, JSON.stringify(a.metrics),
        a.thumbnailUrl ?? null, a.videoUrl ?? null,
      ],
    );
    created.push(mapAd(rows[0]));
  }
  return created;
}

/** Fila completa de un anuncio (para duplicarlo). */
export async function dbGetAdRow(userId: string, id: string) {
  const { rows } = await query<{
    meta_ad_id: string | null;
    ad_account_id: string;
    campaign_id: string;
    campaign_name: string;
    adset_id: string;
    adset_name: string;
    product_id: string | null;
    copy: string;
    thumbnail_url: string | null;
    video_source: string | null;
  }>(
    `select meta_ad_id, ad_account_id, campaign_id, campaign_name, adset_id, adset_name,
            product_id, copy, thumbnail_url, video_source
       from ads where id=$1 and user_id=$2 limit 1`,
    [id, userId],
  );
  return rows[0] ?? null;
}

// ---------- ejecuciones del motor (auditoría) ----------
export async function dbInsertExecutions(
  userId: string,
  execs: Omit<RuleExecution, "id">[],
): Promise<void> {
  for (const e of execs) {
    await query(
      `insert into rule_executions (user_id, rule_id, ad_id, triggered_at, action_taken, result, details)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [
        userId,
        e.ruleId || null,
        e.adId || null,
        e.triggeredAt,
        e.actionTaken,
        e.result,
        JSON.stringify({ ruleName: e.ruleName, adName: e.adName, text: e.details }),
      ],
    );
  }
}

/** Fila cruda de un anuncio (ids de Meta) para ejecutar mutaciones reales. */
export async function dbGetAdMetaIds(
  userId: string,
  adId: string,
): Promise<{ metaAdId: string | null; adsetId: string | null } | null> {
  const { rows } = await query<{ meta_ad_id: string | null; adset_id: string | null }>(
    `select meta_ad_id, adset_id from ads where id=$1 and user_id=$2 limit 1`,
    [adId, userId],
  );
  if (!rows[0]) return null;
  return { metaAdId: rows[0].meta_ad_id, adsetId: rows[0].adset_id };
}

/** Cuenta publicitaria del usuario (id interno -> act_id de Meta). */
export async function dbGetAdAccount(
  userId: string,
  accountDbId: string,
): Promise<{ id: string; metaAccountId: string } | null> {
  const { rows } = await query<{ id: string; meta_account_id: string }>(
    `select id, meta_account_id from ad_accounts where id=$1 and user_id=$2 limit 1`,
    [accountDbId, userId],
  );
  if (!rows[0]) return null;
  return { id: rows[0].id, metaAccountId: rows[0].meta_account_id };
}

// ---------- contexto para la IA de copywriting ----------

/**
 * Los copies con MEJOR ROAS de la cuenta (con gasto mínimo, para que el ROAS sea
 * significativo). Se usan como ejemplos reales en el prompt de la IA: aprende la
 * voz que YA convierte para esta marca en vez de escribir genérico.
 */
export async function dbTopAdCopies(
  userId: string,
  accountDbId: string,
  limit = 5,
  minSpend = 20000,
): Promise<string[]> {
  const { rows } = await query<{ copy: string }>(
    `select copy from ads
       where user_id=$1 and ad_account_id=$2
         and copy is not null and length(trim(copy)) > 15
         and (metrics->>'spend')::numeric >= $3
       order by (metrics->>'roas')::numeric desc nulls last
       limit $4`,
    [userId, accountDbId, minSpend, limit],
  );
  return rows.map((r) => r.copy).filter(Boolean);
}

// ---------- piloto automático persistente (para el job 24/7) ----------

/** Prende/apaga el piloto automático persistente de una cuenta. */
export async function dbSetAutomationEnabled(userId: string, accountDbId: string, on: boolean): Promise<void> {
  await query(`update ad_accounts set automation_enabled=$1 where id=$2 and user_id=$3`, [on, accountDbId, userId]);
}

/** Todas las cuentas (de cualquier usuario) con piloto automático prendido. */
export async function dbAccountsWithAutomation(): Promise<{ userId: string; accountDbId: string }[]> {
  const { rows } = await query<{ user_id: string; id: string }>(
    `select user_id, id from ad_accounts where automation_enabled = true`,
  );
  return rows.map((r) => ({ userId: r.user_id, accountDbId: r.id }));
}

// ---------- histórico diario de métricas (ventanas reales del motor) ----------

/** Upsert en lote del histórico diario + limpieza de filas viejas (>95 días). */
export async function dbUpsertDailyMetrics(
  userId: string,
  rows: { metaAdId: string; day: string; spend: number; impressions: number; clicks: number; purchases: number; revenue: number }[],
): Promise<void> {
  if (rows.length > 0) {
    await query(
      `insert into ad_metrics_daily (user_id, meta_ad_id, day, spend, impressions, clicks, purchases, revenue)
       select $1, * from unnest(
         $2::text[], $3::date[], $4::numeric[], $5::bigint[], $6::bigint[], $7::numeric[], $8::numeric[]
       )
       on conflict (meta_ad_id, day) do update set
         spend=excluded.spend, impressions=excluded.impressions, clicks=excluded.clicks,
         purchases=excluded.purchases, revenue=excluded.revenue, user_id=excluded.user_id`,
      [
        userId,
        rows.map((r) => r.metaAdId),
        rows.map((r) => r.day),
        rows.map((r) => r.spend),
        rows.map((r) => Math.round(r.impressions)),
        rows.map((r) => Math.round(r.clicks)),
        rows.map((r) => r.purchases),
        rows.map((r) => r.revenue),
      ],
    );
  }
  await query(`delete from ad_metrics_daily where user_id=$1 and day < (current_date - 95)`, [userId]);
}

/** Histórico diario de los últimos ~31 días agrupado por meta_ad_id. */
export async function dbGetDailyMetrics(userId: string): Promise<Map<string, DailyRow[]>> {
  const { rows } = await query<{
    meta_ad_id: string;
    day: string;
    spend: string;
    impressions: string;
    clicks: string;
    purchases: string;
    revenue: string;
  }>(
    `select meta_ad_id, to_char(day,'YYYY-MM-DD') as day, spend, impressions, clicks, purchases, revenue
       from ad_metrics_daily
      where user_id=$1 and day >= (current_date - 31)
      order by day desc`,
    [userId],
  );
  const byAd = new Map<string, DailyRow[]>();
  for (const r of rows) {
    const arr = byAd.get(r.meta_ad_id) ?? [];
    arr.push({
      day: r.day,
      spend: Number(r.spend),
      impressions: Number(r.impressions),
      clicks: Number(r.clicks),
      purchases: Number(r.purchases),
      revenue: Number(r.revenue),
    });
    byAd.set(r.meta_ad_id, arr);
  }
  return byAd;
}

/** Brief de marca guardado (null si nunca se editó). */
export async function dbGetBrandBrief(userId: string): Promise<string | null> {
  const { rows } = await query<{ brand_brief: string | null }>(
    `select brand_brief from users where id=$1 limit 1`,
    [userId],
  );
  return rows[0]?.brand_brief ?? null;
}

/** Guarda el brief de marca del usuario. */
export async function dbSetBrandBrief(userId: string, brief: string): Promise<void> {
  await query(`update users set brand_brief=$1 where id=$2`, [brief, userId]);
}

/** Token de Google descifrado (para usar Drive). Null si no hay conexión. */
export async function getGoogleAccessToken(userId: string): Promise<string | null> {
  const { rows } = await query(
    `select access_token from accounts where "userId"=$1 and provider='google' limit 1`,
    [userId],
  );
  if (!rows[0]?.access_token) return null;
  try {
    return decrypt(rows[0].access_token);
  } catch {
    return null;
  }
}
