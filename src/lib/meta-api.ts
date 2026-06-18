import "server-only";
import { query } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import type { Ad, AdMetrics } from "@/lib/types";

/**
 * Cliente REAL de la Meta Marketing API (Graph). Lee campañas/anuncios/insights
 * y ejecuta cambios (pausar, activar, presupuesto) sobre la cuenta del usuario.
 * El token vive cifrado en la tabla accounts (provider='meta').
 */

// v19.0 fue deprecada (21-may-2026). v23.0 es estable y post-deprecaciones clave
// (instagram_actor_id→instagram_user_id, bundle STANDARD_ENHANCEMENTS). Override
// por META_API_VERSION si hace falta.
const V = process.env.META_API_VERSION ?? "v23.0";
const GRAPH = `https://graph.facebook.com/${V}`;

class MetaApiError extends Error {}

interface GraphErrorBody {
  message?: string;
  error_user_title?: string;
  error_user_msg?: string;
}

/** Mensaje útil: Meta suele mandar la explicación real en error_user_msg. */
function graphErrorMessage(e: GraphErrorBody | undefined, fallback: string): string {
  if (!e) return fallback;
  if (e.error_user_msg) {
    return e.error_user_title ? `${e.error_user_title}: ${e.error_user_msg}` : e.error_user_msg;
  }
  return e.message ?? fallback;
}

async function graphFetch<T>(path: string, token: string, params: Record<string, string> = {}): Promise<T> {
  const qs = new URLSearchParams({ ...params, access_token: token });
  const res = await fetch(`${GRAPH}/${path}?${qs.toString()}`);
  const body = (await res.json()) as T & { error?: GraphErrorBody };
  if (!res.ok || body?.error) {
    throw new MetaApiError(graphErrorMessage(body?.error, `Graph ${path}: HTTP ${res.status}`));
  }
  return body;
}

async function graphPost<T>(path: string, token: string, params: Record<string, string>): Promise<T> {
  const body = new URLSearchParams({ ...params, access_token: token });
  const res = await fetch(`${GRAPH}/${path}`, { method: "POST", body });
  const json = (await res.json()) as T & { error?: GraphErrorBody };
  if (!res.ok || json?.error) {
    throw new MetaApiError(
      graphErrorMessage(json?.error, `Graph POST ${path}: HTTP ${res.status}`),
    );
  }
  return json;
}

/** Token de Meta del usuario, descifrado. */
export async function getMetaToken(userId: string): Promise<string | null> {
  const { rows } = await query(
    `select access_token from accounts where "userId"=$1 and provider='meta' limit 1`,
    [userId],
  );
  if (!rows[0]?.access_token) return null;
  try {
    return decrypt(rows[0].access_token);
  } catch {
    return null;
  }
}

// ---------- lecturas ----------

export interface RealCampaign {
  id: string;
  name: string;
  objective?: string;
  status?: string;
  /** Estado real incluyendo herencia (ACTIVE, PAUSED, ARCHIVED, …). */
  effective_status?: string;
}
export async function listCampaigns(token: string, actId: string): Promise<RealCampaign[]> {
  const data = await graphFetch<{ data: RealCampaign[] }>(`${actId}/campaigns`, token, {
    fields: "id,name,objective,status,effective_status",
    limit: "200",
  });
  return data.data ?? [];
}

export interface RealAdSet {
  id: string;
  name: string;
  daily_budget?: string;
  status?: string;
  campaign_id?: string;
  /** Estado real incluyendo herencia (ej. CAMPAIGN_PAUSED si la campaña está pausada). */
  effective_status?: string;
  /** Destino del adset: si incluye PHONE_CALL, el creativo necesita teléfono. */
  destination_type?: string;
  /** Objeto promocionado: en adsets de conversión trae el pixel + evento. */
  promoted_object?: { pixel_id?: string; custom_event_type?: string } | null;
}
export async function listAdSets(token: string, campaignId: string): Promise<RealAdSet[]> {
  const data = await graphFetch<{ data: RealAdSet[] }>(`${campaignId}/adsets`, token, {
    fields: "id,name,daily_budget,status,campaign_id,effective_status,destination_type,promoted_object",
    limit: "200",
  });
  return data.data ?? [];
}

/** Lee el destino de un adset puntual (guard para la creación de anuncios). */
export async function getAdSetDestination(token: string, adsetId: string): Promise<string | null> {
  try {
    const data = await graphFetch<{ destination_type?: string }>(`${adsetId}`, token, {
      fields: "destination_type",
    });
    return data.destination_type ?? null;
  } catch {
    return null;
  }
}

export interface RealCampaignFull {
  id: string;
  name: string;
  status?: string;
  effective_status?: string;
  objective?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  created_time?: string;
}

/** Campañas con presupuesto (para la pantalla de administración). */
export async function listCampaignsFull(token: string, actId: string): Promise<RealCampaignFull[]> {
  const data = await graphFetch<{ data: RealCampaignFull[] }>(`${actId}/campaigns`, token, {
    fields: "id,name,status,effective_status,objective,daily_budget,lifetime_budget,created_time",
    limit: "200",
  });
  return data.data ?? [];
}

/** Todos los adsets de la cuenta en UNA llamada (se agrupan por campaña después). */
export async function listAccountAdSets(token: string, actId: string): Promise<RealAdSet[]> {
  const data = await graphFetch<{ data: RealAdSet[] }>(`${actId}/adsets`, token, {
    fields: "id,name,daily_budget,status,campaign_id,destination_type",
    limit: "500",
  });
  return data.data ?? [];
}

// ---------- administración de campañas y adsets (mutaciones reales) ----------

export async function setCampaignStatus(token: string, campaignId: string, status: "ACTIVE" | "PAUSED") {
  await graphPost(`${campaignId}`, token, { status });
}
export async function renameCampaign(token: string, campaignId: string, name: string) {
  await graphPost(`${campaignId}`, token, { name });
}
/** Presupuesto diario de campaña (CBO), en moneda de la cuenta. */
export async function setCampaignBudget(token: string, campaignId: string, dailyBudget: number) {
  await graphPost(`${campaignId}`, token, { daily_budget: String(Math.round(dailyBudget * 100)) });
}
export async function deleteCampaign(token: string, campaignId: string) {
  const qs = new URLSearchParams({ access_token: token });
  const res = await fetch(`${GRAPH}/${campaignId}?${qs.toString()}`, { method: "DELETE" });
  const json = (await res.json()) as { error?: GraphErrorBody };
  if (!res.ok || json?.error) {
    throw new MetaApiError(graphErrorMessage(json?.error, "No se pudo eliminar la campaña"));
  }
}

export async function setAdSetStatus(token: string, adsetId: string, status: "ACTIVE" | "PAUSED") {
  await graphPost(`${adsetId}`, token, { status });
}
export async function renameAdSet(token: string, adsetId: string, name: string) {
  await graphPost(`${adsetId}`, token, { name });
}
export async function deleteAdSet(token: string, adsetId: string) {
  const qs = new URLSearchParams({ access_token: token });
  const res = await fetch(`${GRAPH}/${adsetId}?${qs.toString()}`, { method: "DELETE" });
  const json = (await res.json()) as { error?: GraphErrorBody };
  if (!res.ok || json?.error) {
    throw new MetaApiError(graphErrorMessage(json?.error, "No se pudo eliminar el adset"));
  }
}

export interface RealPage {
  id: string;
  name: string;
}
export async function listPages(token: string): Promise<RealPage[]> {
  try {
    const data = await graphFetch<{ data: RealPage[] }>(`me/accounts`, token, {
      fields: "id,name",
      limit: "100",
    });
    return data.data ?? [];
  } catch {
    return [];
  }
}

interface GraphAd {
  id: string;
  name: string;
  status?: string;
  effective_status?: string;
  created_time?: string;
  adset?: {
    id: string;
    name: string;
    daily_budget?: string;
    learning_stage_info?: { status?: string };
  };
  campaign?: { id: string; name: string };
  creative?: {
    body?: string;
    thumbnail_url?: string;
    video_id?: string;
    object_story_spec?: { video_data?: { video_id?: string } };
    asset_feed_spec?: { videos?: { video_id?: string }[] };
  };
}

/** El video del creativo puede venir en tres lugares según el tipo de anuncio. */
function creativeVideoId(c?: GraphAd["creative"]): string | null {
  return (
    c?.object_story_spec?.video_data?.video_id ??
    c?.asset_feed_spec?.videos?.[0]?.video_id ??
    c?.video_id ??
    null
  );
}

/**
 * URLs de reproducción de los videos de la cuenta. El nodo /{video_id} está
 * vedado sin App Review (#10), pero el edge /act_X/advideos SÍ devuelve
 * `source` con permisos de ads. Paginamos y armamos el mapa id -> mp4.
 */
async function collectVideoSources(firstUrl: string, into: Map<string, string>): Promise<void> {
  let url: string | null = firstUrl;
  for (let i = 0; i < 10 && url; i++) {
    try {
      const res = await fetch(url);
      const body = (await res.json()) as {
        data?: { id: string; source?: string }[];
        paging?: { next?: string };
        error?: unknown;
      };
      if (body.error) break;
      for (const v of body.data ?? []) {
        if (v.source) into.set(v.id, v.source);
      }
      url = body.paging?.next ?? null;
    } catch {
      break;
    }
  }
}

async function fetchVideoSources(token: string, actId: string): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  // 1) Videos subidos a la cuenta publicitaria.
  await collectVideoSources(
    `${GRAPH}/${actId}/advideos?fields=id,source&limit=100&access_token=${token}`,
    sources,
  );
  // 2) Videos de las páginas (requiere pages_read_engagement; si no está, es no-op).
  try {
    const pagesRes = await graphFetch<{ data: { id: string; access_token?: string }[] }>(
      `me/accounts`,
      token,
      { fields: "id,access_token", limit: "50" },
    );
    for (const page of pagesRes.data ?? []) {
      const pageToken = page.access_token ?? token;
      await collectVideoSources(
        `${GRAPH}/${page.id}/videos?fields=id,source&limit=100&access_token=${pageToken}`,
        sources,
      );
    }
  } catch {
    // sin permiso de páginas: seguimos solo con los advideos
  }
  return sources;
}

interface GraphInsight {
  ad_id: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  ctr?: string;
  reach?: string;
  frequency?: string;
  cpm?: string;
  inline_link_clicks?: string;
  actions?: { action_type: string; value: string }[];
  purchase_roas?: { action_type: string; value: string }[];
  video_thruplay_watched_actions?: { action_type: string; value: string }[];
}

function pickAction(actions: GraphInsight["actions"], types: string[]): number {
  if (!actions) return 0;
  for (const t of types) {
    const found = actions.find((a) => a.action_type === t);
    if (found) return Number(found.value) || 0;
  }
  return 0;
}

function pickPurchases(actions?: GraphInsight["actions"]): number {
  return pickAction(actions, ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"]);
}

// ---------- histórico diario (para ventanas reales del motor de reglas) ----------

export interface DailyMetricRow {
  metaAdId: string;
  day: string; // YYYY-MM-DD
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  revenue: number; // valor de las compras (para recomputar ROAS por ventana)
}

/**
 * Insights DÍA POR DÍA (time_increment=1) de los últimos 30 días, paginado.
 * Una sola query por cuenta (Meta la devuelve desglosada). Cuidar el rate limit:
 * llamar en el sync completo / el job, no en cada tick.
 */
export async function fetchDailyInsights(token: string, actId: string): Promise<DailyMetricRow[]> {
  const rows: DailyMetricRow[] = [];
  const qs = new URLSearchParams({
    level: "ad",
    fields: "ad_id,spend,impressions,clicks,actions,action_values",
    date_preset: "last_30d",
    time_increment: "1",
    limit: "500",
    access_token: token,
  });
  type DailyInsight = GraphInsight & {
    date_start?: string;
    action_values?: { action_type: string; value: string }[];
  };
  type DailyBody = { data?: DailyInsight[]; paging?: { next?: string }; error?: unknown } | null;
  let url: string | null = `${GRAPH}/${actId}/insights?${qs.toString()}`;
  for (let i = 0; i < 30 && url; i++) {
    const body: DailyBody = await fetch(url)
      .then((r) => r.json())
      .catch(() => null);
    if (!body || body.error) break;
    for (const d of body.data ?? []) {
      const purchases = pickPurchases(d.actions);
      const revenue = pickAction(
        d.action_values,
        ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"],
      );
      rows.push({
        metaAdId: d.ad_id,
        day: (d.date_start ?? "").slice(0, 10),
        spend: Number(d.spend ?? 0),
        impressions: Number(d.impressions ?? 0),
        clicks: Number(d.clicks ?? 0),
        purchases,
        revenue,
      });
    }
    url = body.paging?.next ?? null;
  }
  return rows.filter((r) => r.metaAdId && r.day);
}

function zeroMetrics(): AdMetrics {
  return { spend: 0, impressions: 0, clicks: 0, ctr: 0, cpa: 0, roas: 0, purchases: 0 };
}

function toMetrics(i: GraphInsight | undefined): AdMetrics {
  if (!i) return zeroMetrics();
  const spend = Number(i.spend ?? 0);
  const purchases = pickPurchases(i.actions);
  const roas = Number(i.purchase_roas?.[0]?.value ?? 0);
  return {
    spend,
    impressions: Number(i.impressions ?? 0),
    clicks: Number(i.clicks ?? 0),
    ctr: Number(Number(i.ctr ?? 0).toFixed(2)),
    cpa: purchases > 0 ? Number((spend / purchases).toFixed(2)) : 0,
    roas: Number(roas.toFixed(2)),
    purchases,
    // Métricas pro (blueprint M9)
    reach: Number(i.reach ?? 0),
    frequency: Number(Number(i.frequency ?? 0).toFixed(2)),
    cpm: Number(Number(i.cpm ?? 0).toFixed(2)),
    linkClicks: Number(i.inline_link_clicks ?? 0),
    lpv: pickAction(i.actions, ["landing_page_view"]),
    atc: pickAction(i.actions, ["omni_add_to_cart", "add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"]),
    ic: pickAction(i.actions, ["omni_initiated_checkout", "initiate_checkout", "offsite_conversion.fb_pixel_initiate_checkout"]),
    video3s: pickAction(i.actions, ["video_view"]),
    thruplay: Number(i.video_thruplay_watched_actions?.[0]?.value ?? 0),
  };
}

// ---------- caché de insights (acelera el cambio de período) ----------
// Clave: act|preset. Volver a un período visto hace <10 min no llama a Meta.
const INSIGHTS_TTL_MS = 10 * 60 * 1000;
const insightsCache = new Map<string, { at: number; metrics: Map<string, AdMetrics> }>();

/** Insights por anuncio para un período, con caché de 10 minutos. */
async function fetchInsightsMap(
  token: string,
  actId: string,
  datePreset: string,
  fresh = false,
): Promise<Map<string, AdMetrics>> {
  const key = `${actId}|${datePreset}`;
  const hit = insightsCache.get(key);
  if (!fresh && hit && Date.now() - hit.at < INSIGHTS_TTL_MS) return hit.metrics;

  const res = await graphFetch<{ data: GraphInsight[] }>(`${actId}/insights`, token, {
    level: "ad",
    fields:
      "ad_id,spend,impressions,clicks,ctr,reach,frequency,cpm,inline_link_clicks,actions,purchase_roas,video_thruplay_watched_actions",
    date_preset: datePreset,
    limit: "500",
  }).catch(() => ({ data: [] as GraphInsight[] }));

  const metrics = new Map(res.data.map((i) => [i.ad_id, toMetrics(i)]));
  insightsCache.set(key, { at: Date.now(), metrics });
  return metrics;
}

/**
 * Aplica un mapa meta_ad_id -> métricas en UN solo round-trip a la base,
 * y pone en cero los anuncios de la cuenta sin entrega en el período.
 */
async function applyMetricsBatch(
  userId: string,
  accountDbId: string,
  metrics: Map<string, AdMetrics>,
): Promise<void> {
  const ids = [...metrics.keys()];
  if (ids.length > 0) {
    await query(
      `update ads a set metrics = x.value
         from jsonb_each($3::jsonb) as x(key, value)
        where a.user_id = $1 and a.ad_account_id = $2 and a.meta_ad_id = x.key`,
      [userId, accountDbId, JSON.stringify(Object.fromEntries(metrics))],
    );
  }
  await query(
    `update ads set metrics = $3::jsonb
      where user_id = $1 and ad_account_id = $2
        and (meta_ad_id is null or not (meta_ad_id = any($4::text[])))`,
    [userId, accountDbId, JSON.stringify(zeroMetrics()), ids],
  );
}

function mapStatus(s?: string): Ad["status"] {
  switch (s) {
    case "ACTIVE":
      return "active";
    case "PAUSED":
    case "CAMPAIGN_PAUSED":
    case "ADSET_PAUSED":
      return "paused";
    case "PENDING_REVIEW":
    case "IN_PROCESS":
      return "pending";
    case "DISAPPROVED":
    case "WITH_ISSUES":
      return "error";
    case "ARCHIVED":
      return "archived";
    default:
      return "paused";
  }
}

// Por defecto Meta OCULTA los archivados del listado: hay que pedirlos explícito.
const AD_STATUS_FILTERING = JSON.stringify([
  {
    field: "effective_status",
    operator: "IN",
    value: [
      "ACTIVE", "PAUSED", "PENDING_REVIEW", "DISAPPROVED", "CAMPAIGN_PAUSED",
      "ADSET_PAUSED", "IN_PROCESS", "WITH_ISSUES", "ARCHIVED",
    ],
  },
]);

/**
 * Sincroniza una cuenta publicitaria: trae anuncios + insights (últimos 30 días)
 * y los upsertea en la tabla ads. Devuelve cuántos anuncios sincronizó.
 */
export async function syncAccountAds(
  userId: string,
  accountDbId: string,
  actId: string,
  token: string,
  datePreset = "last_30d",
): Promise<number> {
  // Estructura + insights (con caché) + videos, en paralelo.
  const [adsRes, insightsByAd, videoSources] = await Promise.all([
    graphFetch<{ data: GraphAd[] }>(`${actId}/ads`, token, {
      fields:
        "id,name,status,effective_status,created_time,adset{id,name,daily_budget,learning_stage_info},campaign{id,name},creative.thumbnail_width(720).thumbnail_height(900){body,thumbnail_url,video_id,object_story_spec{video_data{video_id}},asset_feed_spec{videos{video_id}}}",
      filtering: AD_STATUS_FILTERING,
      limit: "200",
    }),
    fetchInsightsMap(token, actId, datePreset, true),
    fetchVideoSources(token, actId),
  ]);

  const ads = adsRes.data ?? [];
  if (ads.length === 0) return 0;

  // Upsert de TODOS los anuncios en un solo round-trip (unnest + on conflict).
  const cols = {
    campaignId: [] as string[], campaignName: [] as string[],
    adsetId: [] as string[], adsetName: [] as string[],
    metaAdId: [] as string[], name: [] as string[], copy: [] as (string | null)[],
    status: [] as string[], dailyBudget: [] as number[], metrics: [] as string[],
    thumbnail: [] as (string | null)[], video: [] as (string | null)[],
    learning: [] as (string | null)[], createdTime: [] as (string | null)[],
  };
  for (const ad of ads) {
    const vid = creativeVideoId(ad.creative);
    cols.campaignId.push(ad.campaign?.id ?? "");
    cols.campaignName.push(ad.campaign?.name ?? "");
    cols.adsetId.push(ad.adset?.id ?? "");
    cols.adsetName.push(ad.adset?.name ?? "");
    cols.metaAdId.push(ad.id);
    cols.name.push(ad.name);
    cols.copy.push(ad.creative?.body ?? null);
    cols.status.push(mapStatus(ad.effective_status ?? ad.status));
    cols.dailyBudget.push(ad.adset?.daily_budget ? Number(ad.adset.daily_budget) / 100 : 0);
    cols.metrics.push(JSON.stringify(insightsByAd.get(ad.id) ?? zeroMetrics()));
    cols.thumbnail.push(ad.creative?.thumbnail_url ?? null);
    cols.video.push(vid ? (videoSources.get(vid) ?? null) : null);
    cols.learning.push(ad.adset?.learning_stage_info?.status ?? null);
    cols.createdTime.push(ad.created_time ?? null);
  }

  await query(
    `insert into ads (user_id, ad_account_id, campaign_id, campaign_name, adset_id, adset_name,
                      meta_ad_id, name, copy, status, daily_budget, metrics,
                      thumbnail_url, video_source, learning_status, created_at)
     select $1::uuid, $2::uuid, t.campaign_id, t.campaign_name, t.adset_id, t.adset_name,
            t.meta_ad_id, t.name, t.copy, t.status, t.daily_budget, t.metrics,
            t.thumbnail_url, t.video_source, t.learning_status, coalesce(t.created_time, now())
     from unnest(
       $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[],
       $10::text[], $11::numeric[], $12::jsonb[], $13::text[], $14::text[], $15::text[], $16::timestamptz[]
     ) as t(campaign_id, campaign_name, adset_id, adset_name, meta_ad_id, name, copy,
            status, daily_budget, metrics, thumbnail_url, video_source, learning_status, created_time)
     on conflict (user_id, meta_ad_id) where meta_ad_id is not null
     do update set
       name = excluded.name, status = excluded.status, daily_budget = excluded.daily_budget,
       metrics = excluded.metrics, campaign_id = excluded.campaign_id,
       campaign_name = excluded.campaign_name, adset_id = excluded.adset_id,
       adset_name = excluded.adset_name, copy = coalesce(excluded.copy, ads.copy),
       thumbnail_url = coalesce(excluded.thumbnail_url, ads.thumbnail_url),
       video_source = coalesce(excluded.video_source, ads.video_source),
       learning_status = excluded.learning_status,
       created_at = excluded.created_at`,
    [
      userId, accountDbId,
      cols.campaignId, cols.campaignName, cols.adsetId, cols.adsetName, cols.metaAdId,
      cols.name, cols.copy, cols.status, cols.dailyBudget, cols.metrics,
      cols.thumbnail, cols.video, cols.learning, cols.createdTime,
    ],
  );

  // Huérfanos: como el listado ahora incluye TODOS los estados (hasta archivados),
  // lo que no vino es porque fue ELIMINADO en Meta → lo sacamos de la base.
  await query(
    `delete from ads
      where user_id = $1 and ad_account_id = $2
        and meta_ad_id is not null
        and not (meta_ad_id = any($3::text[]))`,
    [userId, accountDbId, cols.metaAdId],
  );

  return ads.length;
}

/**
 * Sync rápido SOLO de métricas para un período: 1 llamada a Meta (con caché)
 * + 2 queries en lote. No toca estructura, miniaturas ni videos (no cambian
 * con el período). Es lo que corre al cambiar el selector de período.
 */
export async function syncAccountMetricsOnly(
  userId: string,
  accountDbId: string,
  actId: string,
  token: string,
  datePreset: string,
): Promise<number> {
  const metrics = await fetchInsightsMap(token, actId, datePreset);
  await applyMetricsBatch(userId, accountDbId, metrics);
  return metrics.size;
}

/** Sync de métricas de todas las cuentas, en paralelo. */
export async function syncMetricsAllAccounts(
  userId: string,
  datePreset: string,
): Promise<{ accounts: number; ads: number }> {
  const token = await getMetaToken(userId);
  if (!token) return { accounts: 0, ads: 0 };
  const { rows } = await query<{ id: string; meta_account_id: string }>(
    `select id, meta_account_id from ad_accounts where user_id=$1 and status='connected'`,
    [userId],
  );
  const counts = await Promise.all(
    rows.map((acc) =>
      syncAccountMetricsOnly(userId, acc.id, acc.meta_account_id, token, datePreset).catch(() => 0),
    ),
  );
  await generateAlerts(userId).catch(() => 0);
  return { accounts: rows.length, ads: counts.reduce((a, b) => a + b, 0) };
}

/** Sincroniza todas las cuentas conectadas del usuario para el período dado. */
export async function syncAllAccounts(
  userId: string,
  datePreset = "last_30d",
): Promise<{ accounts: number; ads: number }> {
  const token = await getMetaToken(userId);
  if (!token) return { accounts: 0, ads: 0 };
  const { rows } = await query<{ id: string; meta_account_id: string }>(
    `select id, meta_account_id from ad_accounts where user_id=$1 and status='connected'`,
    [userId],
  );
  const counts = await Promise.all(
    rows.map((acc) =>
      syncAccountAds(userId, acc.id, acc.meta_account_id, token, datePreset).catch(() => 0),
    ),
  );
  await generateAlerts(userId).catch(() => 0);
  return { accounts: rows.length, ads: counts.reduce((a, b) => a + b, 0) };
}

/** Gasto del mes en curso a nivel cuenta (para el pacing vs. presupuesto mensual). */
export async function getMonthToDateSpend(token: string, actId: string): Promise<number> {
  try {
    const res = await graphFetch<{ data: { spend?: string }[] }>(`${actId}/insights`, token, {
      level: "account",
      fields: "spend",
      date_preset: "this_month",
    });
    return Number(res.data?.[0]?.spend ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Generador de alertas (blueprint M12). Evalúa los anuncios sincronizados con
 * reglas deterministas y crea alertas en la base (1 por anuncio+tipo por día).
 * Umbrales del blueprint: fatiga = frecuencia >3 con ≥8.000 impresiones.
 */
export async function generateAlerts(userId: string): Promise<number> {
  const { rows: ads } = await query<{
    id: string;
    name: string;
    status: string;
    metrics: AdMetrics;
    target_cpa: string | null;
    target_roas: string | null;
  }>(
    `select a.id, a.name, a.status, a.metrics, acc.target_cpa, acc.target_roas
       from ads a join ad_accounts acc on acc.id = a.ad_account_id
      where a.user_id = $1`,
    [userId],
  );

  const candidates: { adId: string; adName: string; type: string; message: string }[] = [];
  for (const ad of ads) {
    const m = ad.metrics;
    if (!m) continue;
    const targetCpa = ad.target_cpa ? Number(ad.target_cpa) : null;
    const targetRoas = ad.target_roas ? Number(ad.target_roas) : null;

    if (ad.status === "active" && (m.frequency ?? 0) > 3 && m.impressions >= 8000) {
      candidates.push({
        adId: ad.id,
        adName: ad.name,
        type: "fatigue",
        message: `Fatiga creativa: frecuencia ${m.frequency} con ${m.impressions.toLocaleString()} impresiones. Refrescá el creativo o pausá.`,
      });
    }
    if (ad.status === "active" && targetCpa && m.cpa > targetCpa && m.spend > targetCpa) {
      candidates.push({
        adId: ad.id,
        adName: ad.name,
        type: "cpa_high",
        message: `CPA $${m.cpa.toLocaleString()} por encima del objetivo $${targetCpa.toLocaleString()}.`,
      });
    }
    if (ad.status === "active" && targetRoas && m.spend > 0 && m.roas < targetRoas * 0.8) {
      candidates.push({
        adId: ad.id,
        adName: ad.name,
        type: "roas_low",
        message: `ROAS ${m.roas}x muy por debajo del objetivo ${targetRoas}x.`,
      });
    }
    if (ad.status === "error") {
      candidates.push({
        adId: ad.id,
        adName: ad.name,
        type: "ad_issue",
        message: "El anuncio tiene problemas en Meta (rechazado o con incidencias).",
      });
    }
  }

  let created = 0;
  for (const c of candidates) {
    // Dedupe: una alerta por anuncio+tipo por día.
    const existing = await query(
      `select 1 from alerts where user_id=$1 and ad_id=$2 and type=$3 and created_at::date = now()::date limit 1`,
      [userId, c.adId, c.type],
    );
    if (existing.rows.length > 0) continue;
    await query(
      `insert into alerts (user_id, ad_id, type, message, threshold) values ($1,$2,$3,$4,$5)`,
      [userId, c.adId, c.type, c.message, JSON.stringify({ adName: c.adName })],
    );
    created++;
  }
  return created;
}

// ---------- mutaciones reales ----------

/** Pausa o activa un anuncio REAL en Meta. */
export async function setRealAdStatus(token: string, metaAdId: string, status: "ACTIVE" | "PAUSED") {
  await graphPost(`${metaAdId}`, token, { status });
}

/** Cambia el presupuesto diario REAL de un adset (en la moneda de la cuenta). */
export async function setRealAdSetBudget(token: string, adsetId: string, dailyBudget: number) {
  await graphPost(`${adsetId}`, token, { daily_budget: String(Math.round(dailyBudget * 100)) });
}

/**
 * Duplica un anuncio creando uno NUEVO (pausado). Para videos NO reusa el
 * creativo viejo (suele tener campos deprecados que Meta rechaza): reconstruye
 * un creativo limpio con el mismo video + texto. Si el adset original está
 * archivado, la copia va al primer adset vivo de la misma campaña.
 */
export async function duplicateRealAd(
  token: string,
  actId: string,
  metaAdId: string,
  message?: string,
): Promise<{ newAdId: string; name: string; adsetId: string; movedTo: string | null; copyUsed: string }> {
  const ad = await graphFetch<{
    name: string;
    adset_id: string;
    campaign_id?: string;
    adset?: { effective_status?: string };
    creative?: { id: string };
  }>(`${metaAdId}`, token, {
    fields: "name,adset_id,campaign_id,adset{effective_status},creative{id}",
  });
  if (!ad.creative?.id) throw new MetaApiError("El anuncio no tiene creativo legible");

  // Candidatos de adset destino: el original (si está vivo) y después sus
  // hermanos de campaña — algunos adsets viejos rechazan el formato del creativo.
  const adsetDead = ["ARCHIVED", "DELETED"].includes(ad.adset?.effective_status ?? "");
  const candidates: { id: string; name: string | null }[] = [];
  if (!adsetDead) candidates.push({ id: ad.adset_id, name: null });
  if (ad.campaign_id) {
    const siblings = await graphFetch<{ data: { id: string; name: string }[] }>(
      `${ad.campaign_id}/adsets`,
      token,
      { fields: "id,name", limit: "50" },
    ).catch(() => ({ data: [] as { id: string; name: string }[] }));
    for (const s of siblings.data ?? []) {
      if (s.id !== ad.adset_id) candidates.push({ id: s.id, name: s.name });
    }
  }
  if (candidates.length === 0) {
    throw new MetaApiError(
      "El conjunto original está archivado y su campaña no tiene conjuntos vivos. Creá el anuncio desde 'Subir y crear' eligiendo otro destino.",
    );
  }

  // Contenido del creativo original.
  const cr = await graphFetch<{
    video_id?: string;
    body?: string;
    instagram_user_id?: string;
    object_story_spec?: { page_id?: string; video_data?: { call_to_action?: { value?: { link?: string } } } };
  }>(`${ad.creative.id}`, token, { fields: "video_id,body,instagram_user_id,object_story_spec" });
  const thumb = await graphFetch<{ thumbnail_url?: string }>(`${ad.creative.id}`, token, {
    fields: "thumbnail_url",
    thumbnail_width: "720",
    thumbnail_height: "900",
  }).catch(() => ({ thumbnail_url: undefined }));

  const name = `${ad.name} (copia)`;
  let creativeId: string;
  const finalMessage = (message ?? "").trim() || cr.body || "";

  if (cr.video_id) {
    if (!finalMessage) {
      throw new MetaApiError("Falta el texto del anuncio (el original no lo expone): escribilo al duplicar.");
    }
    const pageId = cr.object_story_spec?.page_id ?? (await listPages(token))[0]?.id;
    if (!pageId) throw new MetaApiError("No encontramos la página de Facebook para el creativo");
    const link = cr.object_story_spec?.video_data?.call_to_action?.value?.link ?? "https://tienda-demo.com";
    // Reconstruimos el creativo COMPLETO (identidad IG + degrees_of_freedom) para
    // que Meta no lo rechace por "deprecated standard_enhancements".
    creativeId = await createRealCreative(token, actId, {
      pageId,
      videoId: cr.video_id,
      message: finalMessage,
      link,
      imageUrl: thumb.thumbnail_url ?? null,
      instagramUserId: cr.instagram_user_id ?? (await resolveInstagramUserId(token, actId)),
    });
  } else {
    // Sin video (imagen/post): probamos reusar el creativo tal cual.
    creativeId = ad.creative.id;
  }

  // Probamos los adsets candidatos en orden: si uno rechaza el formato, seguimos.
  let lastError: Error | null = null;
  for (const cand of candidates.slice(0, 4)) {
    try {
      const json = await graphPost<{ id: string }>(`${actId}/ads`, token, {
        name,
        adset_id: cand.id,
        creative: JSON.stringify({ creative_id: creativeId }),
        status: "PAUSED",
      });
      return { newAdId: json.id, name, adsetId: cand.id, movedTo: cand.name, copyUsed: finalMessage };
    } catch (e) {
      lastError = e instanceof Error ? e : new Error("Error desconocido");
      // Solo tiene sentido reintentar si el problema es de compatibilidad de formato/ubicaciones.
      if (!/formato|format|ubicacion|placement|archivado|archived/i.test(lastError.message)) {
        throw lastError;
      }
    }
  }
  if (!cr.video_id) {
    // El creativo archivado no expone su video por la API: no hay forma de
    // reconstruirlo desde acá. El video original vive en el Drive del usuario.
    throw new MetaApiError(
      "Este anuncio archivado no expone su video por la API de Meta. Para volver a usarlo, creá un anuncio nuevo desde 'Subir y crear' con el video original de tu Drive.",
    );
  }
  throw new MetaApiError(
    `Ningún conjunto de la campaña aceptó el creativo (${lastError?.message ?? "incompatible"}). Probá crearlo desde "Subir y crear" en otra campaña.`,
  );
}

/** Renombra un anuncio REAL en Meta. */
export async function renameRealAd(token: string, metaAdId: string, name: string) {
  await graphPost(`${metaAdId}`, token, { name });
}

/** Elimina un anuncio REAL en Meta (irreversible). */
export async function deleteRealAd(token: string, metaAdId: string) {
  const qs = new URLSearchParams({ access_token: token });
  const res = await fetch(`${GRAPH}/${metaAdId}?${qs.toString()}`, { method: "DELETE" });
  const json = (await res.json()) as { success?: boolean; error?: GraphErrorBody };
  if (!res.ok || json?.error) {
    throw new MetaApiError(graphErrorMessage(json?.error, "No se pudo eliminar el anuncio"));
  }
}

// ---------- creación real de anuncios ----------

/**
 * Umbral para decidir entre subida única y subida resumable (chunked).
 * Meta tira HTTP 413 con body VACÍO en videos grandes subidos de una sola vez
 * (verificado: uno de 116 MB explotaba). 40 MB es un margen conservador por
 * debajo de donde empieza a fallar; arriba de eso vamos directo al protocolo
 * resumable, que es el que Meta banca para archivos pesados.
 */
const SINGLE_UPLOAD_MAX_BYTES = 40 * 1024 * 1024;

/** Tipo del error que Meta devuelve embebido en las respuestas de advideos. */
interface AdVideoError extends GraphErrorBody {
  code?: number;
  is_transient?: boolean;
  error_subcode?: number;
}

/** ¿Es el típico "Service temporarily unavailable" que conviene reintentar? */
function isTransientUploadError(e: AdVideoError | undefined): boolean {
  if (!e) return false;
  return e.is_transient === true || e.code === 2;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sube el video con el protocolo resumable (chunked) de Meta. Es el único que
 * funciona con archivos pesados. Devuelve el video_id que entrega la fase start.
 *
 * Flujo (verificado contra la cuenta real, 116 MB en ~52s):
 *   1. start    → urlencoded, manda file_size, recibe upload_session_id + offsets.
 *   2. transfer → loop: por cada chunk [start,end) subimos un Blob; la respuesta
 *                 nos dicta el próximo rango. Termina cuando start === end.
 *                 Meta decide el tamaño de chunk (1 MB el primero, ~5 MB después).
 *   3. finish   → urlencoded, cierra la sesión.
 * Los chunks fallan SEGUIDO con un error transitorio (code 2 / is_transient):
 * reintentamos el mismo chunk hasta 5 veces con backoff lineal.
 */
/**
 * POST urlencoded a advideos con reintentos ante el error transitorio de Meta
 * (las fases start/finish también lo sufren, no solo los chunks).
 */
async function advideosPost<T extends { error?: AdVideoError }>(
  actId: string,
  params: Record<string, string>,
  fallbackMsg: string,
): Promise<T> {
  let lastError: AdVideoError | undefined;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(`${GRAPH}/${actId}/advideos`, {
      method: "POST",
      body: new URLSearchParams(params),
    });
    const raw = await res.text();
    let json: T;
    try {
      json = raw ? (JSON.parse(raw) as T) : ({} as T);
    } catch {
      json = { error: { message: `Respuesta ilegible de Meta (HTTP ${res.status})`, is_transient: true } } as T;
    }
    if (res.ok && !json.error) return json;
    lastError = json.error ?? { message: `HTTP ${res.status} sin detalle`, is_transient: true };
    console.log(`[upload-video] ${params.upload_phase} intento ${attempt} falló:`, JSON.stringify(lastError));
    if (!isTransientUploadError(lastError) || attempt === 5) {
      throw new MetaApiError(graphErrorMessage(lastError, fallbackMsg));
    }
    await sleep(1000 * attempt);
  }
  throw new MetaApiError(graphErrorMessage(lastError, fallbackMsg)); // inalcanzable
}

async function uploadVideoChunked(
  token: string,
  actId: string,
  buf: ArrayBuffer,
  filename: string,
): Promise<string> {
  const bytes = new Uint8Array(buf);
  console.log(`[upload-video] chunked start: ${filename} (${(buf.byteLength / 1e6).toFixed(1)} MB)`);

  // --- Fase start: avisamos el tamaño total y abrimos la sesión. ---
  const startJson = await advideosPost<{
    video_id?: string;
    upload_session_id?: string;
    start_offset?: string;
    end_offset?: string;
    error?: AdVideoError;
  }>(
    actId,
    { upload_phase: "start", file_size: String(buf.byteLength), access_token: token },
    "No se pudo iniciar la subida del video a Meta",
  );
  if (!startJson.upload_session_id || !startJson.video_id) {
    throw new MetaApiError("Meta no abrió la sesión de subida del video");
  }

  const videoId = startJson.video_id;
  const sessionId = startJson.upload_session_id;
  // Los offsets vienen como strings; los manejamos como números.
  let start = Number(startJson.start_offset ?? 0);
  let end = Number(startJson.end_offset ?? 0);

  // --- Fase transfer: subimos chunk por chunk hasta cubrir todo el archivo. ---
  while (start < end) {
    const chunk = bytes.subarray(start, end);

    let transferred = false;
    let lastError: AdVideoError | undefined;
    // Hasta 5 intentos por chunk: el "Service temporarily unavailable" es común.
    for (let attempt = 1; attempt <= 5; attempt++) {
      const fd = new FormData();
      fd.append("upload_phase", "transfer");
      fd.append("upload_session_id", sessionId);
      fd.append("start_offset", String(start));
      fd.append("video_file_chunk", new Blob([chunk], { type: "application/octet-stream" }), filename);
      fd.append("access_token", token);

      const res = await fetch(`${GRAPH}/${actId}/advideos`, { method: "POST", body: fd });
      // Texto + parse defensivo: un body vacío/no-JSON no debe enmascarar el error.
      const raw = await res.text();
      let json: { start_offset?: string; end_offset?: string; error?: AdVideoError } = {};
      try {
        json = raw ? JSON.parse(raw) : {};
      } catch {
        json = { error: { message: `Respuesta ilegible de Meta (HTTP ${res.status})`, is_transient: true } };
      }

      if (res.ok && !json.error && json.start_offset != null) {
        // Meta nos dicta el próximo rango; termina cuando start === end.
        start = Number(json.start_offset);
        end = Number(json.end_offset ?? end);
        transferred = true;
        break;
      }

      lastError = json.error ?? { message: `Meta no devolvió offsets (HTTP ${res.status})`, is_transient: true };
      console.log(`[upload-video] transfer ${start}-${end} intento ${attempt} falló:`, JSON.stringify(lastError));
      if (!isTransientUploadError(lastError)) {
        // Error real (no transitorio): no tiene sentido reintentar.
        throw new MetaApiError(graphErrorMessage(lastError, "Falló la subida de un fragmento del video"));
      }
      // Transitorio: backoff lineal (1s × intento) y reintentamos el MISMO chunk.
      await sleep(1000 * attempt);
    }

    if (!transferred) {
      throw new MetaApiError(
        graphErrorMessage(lastError, "Meta rechazó un fragmento del video tras varios reintentos"),
      );
    }
  }

  // --- Fase finish: cerramos la sesión. ---
  await advideosPost<{ success?: boolean; error?: AdVideoError }>(
    actId,
    { upload_phase: "finish", upload_session_id: sessionId, title: filename, access_token: token },
    "No se pudo finalizar la subida del video a Meta",
  );

  console.log(`[upload-video] chunked OK: ${filename} → video ${videoId}`);
  return videoId;
}

/**
 * Sube un video (buffer) a la cuenta. Devuelve el id del video en Meta.
 *
 * Videos grandes (> 40 MB) van directo por el protocolo resumable: la subida
 * única tira HTTP 413 con body vacío y el `res.json()` explotaba con "Unexpected
 * end of JSON input", enmascarando el error real. Los chicos siguen yendo por el
 * POST único (más simple/rápido), pero leemos la respuesta con `res.text()` para
 * no romper ante un body vacío, y si igual aparece un 413 hacemos fallback
 * automático al chunked en lugar de fallar.
 */
export async function uploadVideoToMeta(
  token: string,
  actId: string,
  buf: ArrayBuffer,
  filename: string,
): Promise<string> {
  if (buf.byteLength > SINGLE_UPLOAD_MAX_BYTES) {
    return uploadVideoChunked(token, actId, buf, filename);
  }

  // POST único, con hasta 3 intentos por el error transitorio code 2.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const fd = new FormData();
    fd.append("source", new Blob([buf], { type: "video/mp4" }), filename);
    fd.append("access_token", token);
    const res = await fetch(`${GRAPH}/${actId}/advideos`, { method: "POST", body: fd });

    // Leemos como texto: un 413 viene con body VACÍO y `res.json()` explotaría.
    const raw = await res.text();
    let json: { id?: string; error?: AdVideoError } | null = null;
    if (raw) {
      try {
        json = JSON.parse(raw) as { id?: string; error?: AdVideoError };
      } catch {
        json = null; // body no-JSON (típico del 413 cuando trae algo de HTML).
      }
    }

    // 413 o body vacío/ilegible ⇒ era demasiado grande para la subida única:
    // caemos automáticamente al protocolo resumable.
    if (res.status === 413 || (!res.ok && json === null)) {
      console.log(`[upload-video] POST único HTTP ${res.status} sin JSON → fallback a chunked (${filename})`);
      return uploadVideoChunked(token, actId, buf, filename);
    }

    if (res.ok && json?.id) return json.id;

    // Error transitorio: reintentamos el POST único con backoff lineal.
    if (isTransientUploadError(json?.error) && attempt < 3) {
      console.log(`[upload-video] POST único intento ${attempt} transitorio:`, JSON.stringify(json?.error));
      await sleep(1000 * attempt);
      continue;
    }

    throw new MetaApiError(graphErrorMessage(json?.error, "No se pudo subir el video"));
  }

  // Inalcanzable: el loop siempre retorna o lanza, pero TS necesita el cierre.
  throw new MetaApiError("No se pudo subir el video");
}

/** Espera a que Meta termine de procesar el video (máx ~4 min). */
export async function waitForVideoReady(token: string, videoId: string): Promise<void> {
  // Un video de 116 MB tardó ~40s en procesarse; los más largos pueden tardar
  // varios minutos. Polleamos cada 5s (no menos: cada poll es una llamada a la
  // API y la cuenta tiene rate limit — código 17 — fácil de agotar).
  for (let i = 0; i < 48; i++) {
    const data = await graphFetch<{ status?: { video_status?: string } }>(`${videoId}`, token, {
      fields: "status",
    });
    if (data.status?.video_status === "ready") return;
    if (data.status?.video_status === "error") throw new MetaApiError("Meta no pudo procesar el video");
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new MetaApiError("El video sigue procesándose; probá de nuevo en unos minutos");
}

/** Miniatura del video (la preferida) para el creativo. */
export async function getVideoThumbnail(token: string, videoId: string): Promise<string | null> {
  try {
    const data = await graphFetch<{ data: { uri: string; is_preferred?: boolean }[] }>(
      `${videoId}/thumbnails`,
      token,
      {},
    );
    const thumbs = data.data ?? [];
    return (thumbs.find((t) => t.is_preferred) ?? thumbs[0])?.uri ?? null;
  } catch {
    return null;
  }
}

/** Tipos de botón (CTA) que ofrecemos en el form. Validados contra esta lista. */
export type CtaType = "LEARN_MORE" | "SHOP_NOW" | "BUY_NOW" | "SEE_DETAILS" | "ORDER_NOW";
const CTA_TYPES: CtaType[] = ["LEARN_MORE", "SHOP_NOW", "BUY_NOW", "SEE_DETAILS", "ORDER_NOW"];
export function normalizeCta(value: string | undefined): CtaType {
  return CTA_TYPES.includes(value as CtaType) ? (value as CtaType) : "LEARN_MORE";
}

/**
 * Normaliza un teléfono argentino al formato que Meta acepta en los anuncios con
 * llamada: `tel:+54<area><numero>` SIN el 9 de celular (verificado: con el 9
 * Meta rechaza "Número de teléfono no válido", subcode 2061044). Ej: el número
 * de Tienda Demo "11 5555 1234" → "tel:+541155551234".
 */
export function normalizeArgPhone(raw: string): string | null {
  let d = (raw || "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("54")) d = d.slice(2); // ya traía el código de país
  if (d.startsWith("0")) d = d.slice(1); // 0 de larga distancia
  if (d.startsWith("9")) d = d.slice(1); // 9 de celular (Meta lo rechaza)
  if (d.length < 8) return null; // muy corto para ser válido
  return `tel:+54${d}`;
}

/**
 * Identidad de Instagram para los anuncios. Los anuncios que el usuario ya tiene
 * andando traen `instagram_user_id`; sin ese campo Meta puede no servir el
 * anuncio en Instagram. Los endpoints de la página/cuenta NO lo exponen (probado:
 * connected_instagram_account devuelve el page_id; los demás piden permisos que
 * no tenemos). La fuente confiable es reusar el MISMO id que usan sus anuncios
 * actuales: lo leemos una vez por cuenta y lo cacheamos en memoria.
 */
const igUserIdCache = new Map<string, string | null>();
export async function resolveInstagramUserId(token: string, actId: string): Promise<string | null> {
  if (igUserIdCache.has(actId)) return igUserIdCache.get(actId) ?? null;
  let result: string | null = null;
  try {
    const data = await graphFetch<{ data: { creative?: { instagram_user_id?: string } }[] }>(
      `${actId}/ads`,
      token,
      {
        fields: "creative{instagram_user_id}",
        filtering: JSON.stringify([
          { field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED"] },
        ]),
        limit: "30",
      },
    );
    for (const ad of data.data ?? []) {
      if (ad.creative?.instagram_user_id) {
        result = ad.creative.instagram_user_id;
        break;
      }
    }
  } catch {
    result = null;
  }
  igUserIdCache.set(actId, result);
  return result;
}

/**
 * Mejoras automáticas de Meta (Advantage+). OJO: en v23 el bundle
 * `standard_enhancements` quedó OBSOLETO y Meta lo RECHAZA (subcode 3858504,
 * "El contenido no debería incluir mejoras estándar") → hay que configurar
 * funciones individuales. Verificado contra la cuenta real cuáles acepta:
 *  - Advantage+ ON  → advantage_plus_creative OPT_IN (Meta optimiza el creativo).
 *  - Advantage+ OFF → opt-out de las mejoras que Meta prende por defecto, igual
 *    que los anuncios "clásicos" del usuario.
 */
function degreesOfFreedom(advantagePlus: boolean) {
  if (advantagePlus) {
    return { creative_features_spec: { advantage_plus_creative: { enroll_status: "OPT_IN" } } };
  }
  return {
    creative_features_spec: {
      adapt_to_placement: { enroll_status: "OPT_OUT" },
      add_text_overlay: { enroll_status: "OPT_OUT" },
      description_automation: { enroll_status: "OPT_OUT" },
      inline_comment: { enroll_status: "OPT_OUT" },
    },
  };
}

export interface CreateCreativeInput {
  pageId: string;
  videoId: string;
  message: string;
  link: string;
  imageUrl?: string | null;
  /** Titular del anuncio (headline). Opcional pero recomendado. */
  title?: string | null;
  /** Descripción que va bajo el titular. Opcional. */
  linkDescription?: string | null;
  /** Botón del anuncio. Default LEARN_MORE. */
  ctaType?: CtaType;
  /** Identidad de Instagram (resuelta con resolveInstagramUserId). */
  instagramUserId?: string | null;
  /** Prender las mejoras automáticas de Meta (Advantage+). Default false. */
  advantagePlus?: boolean;
  /** Teléfono (ya normalizado a tel:+54…) para adsets "web + llamadas". */
  phoneNumber?: string | null;
}

/** Crea el creativo COMPLETO (video + copy + titular + CTA + identidad IG). */
export async function createRealCreative(
  token: string,
  actId: string,
  input: CreateCreativeInput,
): Promise<string> {
  const videoData: Record<string, unknown> = {
    video_id: input.videoId,
    message: input.message,
    call_to_action: { type: input.ctaType ?? "LEARN_MORE", value: { link: input.link } },
  };
  // image_url alcanza: Meta lo descarga y genera el image_hash solo.
  if (input.imageUrl) videoData.image_url = input.imageUrl;
  if (input.title?.trim()) videoData.title = input.title.trim();
  if (input.linkDescription?.trim()) videoData.link_description = input.linkDescription.trim();

  const storySpec: Record<string, unknown> = { page_id: input.pageId, video_data: videoData };
  // Solo si tenemos la identidad de IG; si no, Meta usa la página de Facebook.
  if (input.instagramUserId) storySpec.instagram_user_id = input.instagramUserId;

  const params: Record<string, string> = {
    object_story_spec: JSON.stringify(storySpec),
    degrees_of_freedom_spec: JSON.stringify(degreesOfFreedom(input.advantagePlus ?? false)),
  };
  // Anuncio con llamada (adsets WEBSITE_AND_PHONE_CALL): el teléfono va en
  // asset_feed_spec.call_ads_configuration (única forma que Meta deja activar
  // por API — verificado replicando un anuncio real que funciona).
  if (input.phoneNumber) {
    params.asset_feed_spec = JSON.stringify({
      call_ads_configuration: {
        call_destination_type: "WEBSITE_AND_CALL",
        phone_number: input.phoneNumber,
      },
    });
  }

  const json = await graphPost<{ id: string }>(`${actId}/adcreatives`, token, params);
  return json.id;
}

// ---------- imágenes (anuncios de foto) ----------

/** Sube una imagen (buffer) a la cuenta. Devuelve el image_hash de Meta. */
export async function uploadImageToMeta(
  token: string,
  actId: string,
  buf: ArrayBuffer,
  filename: string,
): Promise<string> {
  const fd = new FormData();
  fd.append("filename", new Blob([buf]), filename);
  fd.append("access_token", token);
  const res = await fetch(`${GRAPH}/${actId}/adimages`, { method: "POST", body: fd });
  const raw = await res.text();
  let json: { images?: Record<string, { hash?: string }>; error?: AdVideoError } = {};
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    json = {};
  }
  if (!res.ok || json.error) {
    throw new MetaApiError(graphErrorMessage(json.error, "No se pudo subir la imagen a Meta"));
  }
  const first = Object.values(json.images ?? {})[0];
  if (!first?.hash) throw new MetaApiError("Meta no devolvió el hash de la imagen");
  return first.hash;
}

export interface CreateImageCreativeInput {
  pageId: string;
  imageHash: string;
  message: string;
  link: string;
  title?: string | null;
  linkDescription?: string | null;
  ctaType?: CtaType;
  instagramUserId?: string | null;
  advantagePlus?: boolean;
}

/** Crea un creativo de IMAGEN (object_story_spec.link_data + image_hash). */
export async function createImageCreative(
  token: string,
  actId: string,
  input: CreateImageCreativeInput,
): Promise<string> {
  const linkData: Record<string, unknown> = {
    link: input.link,
    message: input.message,
    image_hash: input.imageHash,
    call_to_action: { type: input.ctaType ?? "LEARN_MORE" },
  };
  if (input.title?.trim()) linkData.name = input.title.trim();
  if (input.linkDescription?.trim()) linkData.description = input.linkDescription.trim();

  const storySpec: Record<string, unknown> = { page_id: input.pageId, link_data: linkData };
  if (input.instagramUserId) storySpec.instagram_user_id = input.instagramUserId;

  const json = await graphPost<{ id: string }>(`${actId}/adcreatives`, token, {
    object_story_spec: JSON.stringify(storySpec),
    degrees_of_freedom_spec: JSON.stringify(degreesOfFreedom(input.advantagePlus ?? false)),
  });
  return json.id;
}

// ---------- personalización por ubicación (un anuncio, video por placement) ----------

/** Placements que reciben el video "feed" (horizontal/cuadrado). El resto (stories/
 *  reels, etc.) cae en la regla por defecto → video vertical. Copiado de un anuncio
 *  real del usuario que ya funciona. */
const FEED_PLACEMENTS = {
  age_min: 13,
  age_max: 65,
  publisher_platforms: ["facebook", "instagram", "threads"],
  facebook_positions: ["feed", "instream_video", "marketplace", "facebook_reels_overlay", "profile_feed", "notification"],
  instagram_positions: ["stream", "explore", "explore_home", "profile_feed"],
  threads_positions: ["threads_stream"],
};

export interface CreatePlacementCreativeInput {
  pageId: string;
  feedVideoId: string;
  verticalVideoId: string;
  feedThumb?: string | null;
  verticalThumb?: string | null;
  message: string;
  link: string;
  title?: string | null;
  linkDescription?: string | null;
  ctaType?: CtaType;
  instagramUserId?: string | null;
  advantagePlus?: boolean;
}

/**
 * Crea UN creativo que muestra el video correcto según la ubicación: el "feed"
 * (horizontal/cuadrado) en los feeds, y el "vertical" (9:16) en historias/reels.
 * Es la personalización por ubicación de Meta (asset_feed_spec +
 * asset_customization_rules). Estructura replicada de un anuncio real del usuario.
 */
export async function createPlacementCreative(
  token: string,
  actId: string,
  input: CreatePlacementCreativeInput,
): Promise<string> {
  const title = input.title?.trim() || "";
  const desc = input.linkDescription?.trim() || "";

  const video = (id: string, label: string, thumb?: string | null) => ({
    adlabels: [{ name: label }],
    video_id: id,
    ...(thumb ? { thumbnail_url: thumb } : {}),
  });
  // Cada asset de texto lleva las DOS etiquetas (mismo copy para feed y vertical).
  const shared = (extra: Record<string, unknown>) => ({
    adlabels: [{ name: "feed" }, { name: "vertical" }],
    ...extra,
  });

  const assetFeed: Record<string, unknown> = {
    optimization_type: "PLACEMENT",
    ad_formats: ["AUTOMATIC_FORMAT"],
    videos: [
      video(input.feedVideoId, "video_feed", input.feedThumb),
      video(input.verticalVideoId, "video_vertical", input.verticalThumb),
    ],
    bodies: [shared({ text: input.message })],
    link_urls: [shared({ website_url: input.link })],
    call_to_action_types: [input.ctaType ?? "LEARN_MORE"],
    asset_customization_rules: [
      {
        customization_spec: FEED_PLACEMENTS,
        video_label: { name: "video_feed" },
        body_label: { name: "feed" },
        link_url_label: { name: "feed" },
        ...(title ? { title_label: { name: "feed" } } : {}),
        priority: 1,
      },
      {
        customization_spec: { age_min: 13, age_max: 65 },
        video_label: { name: "video_vertical" },
        body_label: { name: "vertical" },
        link_url_label: { name: "vertical" },
        ...(title ? { title_label: { name: "vertical" } } : {}),
        priority: 2,
      },
    ],
  };
  if (title) assetFeed.titles = [shared({ text: title })];
  if (desc) assetFeed.descriptions = [shared({ text: desc })];

  const storySpec: Record<string, unknown> = { page_id: input.pageId };
  if (input.instagramUserId) storySpec.instagram_user_id = input.instagramUserId;

  const json = await graphPost<{ id: string }>(`${actId}/adcreatives`, token, {
    object_story_spec: JSON.stringify(storySpec),
    asset_feed_spec: JSON.stringify(assetFeed),
    degrees_of_freedom_spec: JSON.stringify(degreesOfFreedom(input.advantagePlus ?? false)),
  });
  return json.id;
}

/** Preview oficial del anuncio (iframe de Meta con el creativo reproducible). */
export async function getAdPreviewIframe(
  token: string,
  metaAdId: string,
  format = "INSTAGRAM_STANDARD",
): Promise<string | null> {
  try {
    const data = await graphFetch<{ data: { body?: string }[] }>(`${metaAdId}/previews`, token, {
      ad_format: format,
    });
    return data.data?.[0]?.body ?? null;
  } catch {
    return null;
  }
}

/** Crea el anuncio (siempre PAUSADO: el usuario lo activa cuando quiere). */
export async function createRealAd(
  token: string,
  actId: string,
  input: { name: string; adsetId: string; creativeId: string },
): Promise<string> {
  const json = await graphPost<{ id: string }>(`${actId}/ads`, token, {
    name: input.name,
    adset_id: input.adsetId,
    creative: JSON.stringify({ creative_id: input.creativeId }),
    status: "PAUSED",
  });
  return json.id;
}
