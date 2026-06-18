// === DEMO MOCK ===
// Versión de demostración SIN backend: estas funciones reemplazan a las "server actions"
// reales (que tocaban Postgres + la API de Meta) por datos inventados en memoria del navegador.
// Mantienen exactamente la misma firma para que el resto de la app funcione sin cambios.
// Recargar la página resetea la demo a su estado inicial.

import type { UserData } from "@/lib/data";
import type { RealCampaign, RealAdSet, RealPage } from "@/lib/meta-api";
import type { DriveListing } from "@/lib/google-api";
import type { CopyBrief, CopyVariant, CreativeVariant } from "@/lib/ai-copy";
import type {
  Ad,
  AdAccount,
  AccountGoals,
  AutomationRule,
  Product,
  RuleExecution,
  Subscription,
} from "@/lib/types";
import {
  DEMO_DATA,
  DEMO_DRIVE,
  DEMO_CAMPAIGN_TREE,
  DEMO_REAL_CAMPAIGNS,
  DEMO_REAL_ADSETS,
  DEMO_PAGES,
  DEMO_AI_VARIANTS,
  DEMO_COPY_VARIANTS,
  DEMO_BRAND_BRIEF,
} from "@/lib/demo-data";

// Estado mutable en memoria (se reinicia al recargar la página).
const state: UserData = structuredClone(DEMO_DATA);
let campaignTree = structuredClone(DEMO_CAMPAIGN_TREE);
let brandBrief = DEMO_BRAND_BRIEF;
let idSeq = 1000;
const nid = (p: string) => `${p}_demo_${++idSeq}`;
const ok = { ok: true as const };
const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function loadData(): Promise<UserData> {
  return structuredClone(state);
}

export async function syncMeta(
  _datePreset?: string,
  _mode: "full" | "metrics" = "full",
): Promise<{ accounts: number; ads: number }> {
  await delay(500);
  return { accounts: state.accounts.length, ads: state.ads.length };
}

// ---------- productos ----------
export async function createProduct(p: Omit<Product, "id">): Promise<Product> {
  const product: Product = { ...p, id: nid("prod") };
  state.products.push(product);
  return product;
}
export async function updateProduct(id: string, p: Omit<Product, "id">): Promise<void> {
  state.products = state.products.map((x) => (x.id === id ? { ...p, id } : x));
}
export async function deleteProduct(id: string): Promise<void> {
  state.products = state.products.filter((x) => x.id !== id);
}

// ---------- reglas ----------
export async function createRule(r: Omit<AutomationRule, "id" | "createdAt">): Promise<AutomationRule> {
  const rule: AutomationRule = { ...r, id: nid("rule"), createdAt: new Date().toISOString() };
  state.rules.push(rule);
  return rule;
}
export async function toggleRule(id: string): Promise<void> {
  state.rules = state.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
}
export async function deleteRule(id: string): Promise<void> {
  state.rules = state.rules.filter((r) => r.id !== id);
}
export async function recordExecutions(execs: Omit<RuleExecution, "id">[]): Promise<void> {
  state.executions = [...execs.map((e) => ({ ...e, id: nid("exec") })), ...state.executions];
}

export interface MutationResult {
  ok: boolean;
  error?: string;
}

export async function setAutomationEnabled(accountDbId: string, on: boolean): Promise<MutationResult> {
  state.accounts = state.accounts.map((a) => (a.id === accountDbId ? { ...a, automationEnabled: on } : a));
  return ok;
}

export interface RunEngineNowResult {
  executions: RuleExecution[];
  dryRun: boolean;
  error?: string;
}
export async function runEngineNow(
  _accountDbId: string,
  opts?: { dryRun?: boolean },
): Promise<RunEngineNowResult> {
  await delay(700);
  const dryRun = opts?.dryRun ?? false;
  const enabled = state.rules.filter((r) => r.enabled);
  const execs: RuleExecution[] = [];
  const stamp = new Date().toISOString();
  for (const ad of state.ads) {
    if (ad.status === "archived") continue;
    const scale = enabled.find((r) => r.action.type === "scale");
    const pause = enabled.find((r) => r.action.type === "pause");
    if (scale && ad.metrics.roas > 3 && ad.metrics.spend > 20000) {
      execs.push({
        id: nid("exec"), ruleId: scale.id, ruleName: scale.name, adId: ad.id, adName: ad.name,
        triggeredAt: stamp, actionTaken: dryRun ? "Subiría presupuesto +20%" : "Subió presupuesto +20%",
        result: dryRun ? "dry-run" : "success", details: `roas=${ad.metrics.roas} > 3 y spend alto`,
      });
      if (!dryRun) ad.dailyBudget = Math.round(ad.dailyBudget * 1.2);
    } else if (pause && ad.status === "active" && ad.metrics.roas > 0 && ad.metrics.roas < 1) {
      execs.push({
        id: nid("exec"), ruleId: pause.id, ruleName: pause.name, adId: ad.id, adName: ad.name,
        triggeredAt: stamp, actionTaken: dryRun ? "Pausaría el anuncio" : "Pausó el anuncio",
        result: dryRun ? "dry-run" : "success", details: `roas=${ad.metrics.roas} < 1`,
      });
      if (!dryRun) ad.status = "paused";
    }
    if (execs.length >= 4) break;
  }
  if (!dryRun) state.executions = [...execs, ...state.executions];
  return { executions: execs, dryRun };
}

// ---------- anuncios ----------
export async function setAdStatus(id: string, status: Ad["status"]): Promise<MutationResult> {
  await delay(400);
  state.ads = state.ads.map((a) => (a.id === id ? { ...a, status } : a));
  return ok;
}
export async function setAdBudget(id: string, budget: number): Promise<MutationResult> {
  await delay(400);
  state.ads = state.ads.map((a) => (a.id === id ? { ...a, dailyBudget: budget } : a));
  return ok;
}
export async function duplicateAd(id: string, message?: string): Promise<MutationResult & { movedTo?: string | null }> {
  await delay(600);
  const orig = state.ads.find((a) => a.id === id);
  if (!orig) return { ok: false, error: "Anuncio no encontrado" };
  const copy: Ad = {
    ...structuredClone(orig),
    id: nid("ad"),
    metaAdId: nid("meta"),
    name: `${orig.name} (copia)`,
    status: "paused",
    createdAt: new Date().toISOString(),
    dailyBudget: 0,
    copy: message?.trim() || orig.copy,
    metrics: { spend: 0, impressions: 0, clicks: 0, ctr: 0, cpa: 0, roas: 0, purchases: 0 },
  };
  state.ads.unshift(copy);
  return { ok: true, movedTo: null };
}
export async function renameAd(id: string, name: string): Promise<MutationResult> {
  await delay(400);
  const trimmed = name.trim();
  if (trimmed.length < 2) return { ok: false, error: "El nombre es demasiado corto" };
  state.ads = state.ads.map((a) => (a.id === id ? { ...a, name: trimmed } : a));
  return ok;
}
export async function deleteAd(id: string): Promise<MutationResult> {
  await delay(500);
  state.ads = state.ads.filter((a) => a.id !== id);
  return ok;
}

// ---------- campañas / adsets ----------
export interface CampaignNode {
  id: string;
  name: string;
  status: string;
  objective: string;
  createdTime: string | null;
  dailyBudget: number | null;
  lifetimeBudget: number | null;
  adsets: {
    id: string;
    name: string;
    status: string;
    dailyBudget: number | null;
    destinationType: string | null;
  }[];
}

export async function getCampaignTree(_accountDbId: string): Promise<CampaignNode[]> {
  await delay(400);
  return structuredClone(campaignTree);
}

function patchCampaign(id: string, patch: (c: (typeof campaignTree)[number]) => void): MutationResult {
  campaignTree = campaignTree.map((c) => {
    if (c.id === id) { const copy = structuredClone(c); patch(copy); return copy; }
    return c;
  });
  return ok;
}
function patchAdset(id: string, patch: (a: (typeof campaignTree)[number]["adsets"][number]) => void): MutationResult {
  campaignTree = campaignTree.map((c) => ({
    ...c,
    adsets: c.adsets.map((a) => { if (a.id === id) { const copy = structuredClone(a); patch(copy); return copy; } return a; }),
  }));
  return ok;
}

export async function setCampaignStatus(id: string, status: "ACTIVE" | "PAUSED"): Promise<MutationResult> {
  await delay(400); return patchCampaign(id, (c) => { c.status = status; });
}
export async function renameCampaign(id: string, name: string): Promise<MutationResult> {
  if (name.trim().length < 2) return { ok: false, error: "El nombre es demasiado corto" };
  await delay(400); return patchCampaign(id, (c) => { c.name = name.trim(); });
}
export async function setCampaignBudget(id: string, dailyBudget: number): Promise<MutationResult> {
  if (!Number.isFinite(dailyBudget) || dailyBudget <= 0) return { ok: false, error: "Presupuesto inválido" };
  await delay(400); return patchCampaign(id, (c) => { c.dailyBudget = dailyBudget; });
}
export async function deleteCampaignAction(id: string): Promise<MutationResult> {
  await delay(400); campaignTree = campaignTree.filter((c) => c.id !== id); return ok;
}
export async function setAdSetStatusAction(id: string, status: "ACTIVE" | "PAUSED"): Promise<MutationResult> {
  await delay(400); return patchAdset(id, (a) => { a.status = status; });
}
export async function renameAdSet(id: string, name: string): Promise<MutationResult> {
  if (name.trim().length < 2) return { ok: false, error: "El nombre es demasiado corto" };
  await delay(400); return patchAdset(id, (a) => { a.name = name.trim(); });
}
export async function setAdSetBudgetAction(id: string, dailyBudget: number): Promise<MutationResult> {
  if (!Number.isFinite(dailyBudget) || dailyBudget <= 0) return { ok: false, error: "Presupuesto inválido" };
  await delay(400); return patchAdset(id, (a) => { a.dailyBudget = dailyBudget; });
}
export async function deleteAdSetAction(id: string): Promise<MutationResult> {
  await delay(400);
  campaignTree = campaignTree.map((c) => ({ ...c, adsets: c.adsets.filter((a) => a.id !== id) }));
  return ok;
}

// ---------- cuentas / alertas / plan ----------
export async function setAccountStatus(id: string, status: AdAccount["status"]): Promise<void> {
  state.accounts = state.accounts.map((a) => (a.id === id ? { ...a, status } : a));
}
export async function updateAccountGoals(id: string, goals: AccountGoals): Promise<MutationResult> {
  state.accounts = state.accounts.map((a) => (a.id === id ? { ...a, ...goals } : a));
  return ok;
}
export async function getMonthPacing(_accountDbId: string): Promise<{ monthSpend: number }> {
  const total = state.ads.reduce((s, a) => s + a.metrics.spend, 0);
  // Simulamos "lo gastado en el mes en curso" como una fracción del histórico.
  return { monthSpend: Math.round(total * 0.62) };
}
export async function markAlertRead(id: string): Promise<void> {
  state.alerts = state.alerts.map((a) => (a.id === id ? { ...a, read: true } : a));
}
export async function markAllAlertsRead(): Promise<void> {
  state.alerts = state.alerts.map((a) => ({ ...a, read: true }));
}
export async function setPlan(plan: Subscription["plan"]): Promise<void> {
  state.subscription = { ...state.subscription, plan, status: "active" };
}

// Preview del anuncio: en la demo mostramos la miniatura + el copy (no hay iframe real de Meta).
export async function getAdPreview(adId: string): Promise<string | null> {
  const ad = state.ads.find((a) => a.id === adId);
  if (!ad) return null;
  const safe = (ad.copy || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="padding:18px;max-width:360px;margin:0 auto;text-align:center">
    <img src="${ad.thumbnailUrl}" alt="" style="width:100%;border-radius:14px;display:block" />
    <p style="margin-top:14px;font-size:13px;line-height:1.45;color:#0f172a;text-align:left;white-space:pre-line">${safe}</p>
    <p style="margin-top:8px;font-size:11px;color:#64748b">Vista previa simulada · demo</p>
  </div>`;
}

// ---------- IA: copywriting (simulado) ----------
export interface GenerateCopiesResult {
  variants: CopyVariant[];
  error?: string;
}
export async function generateCopies(_brief: CopyBrief): Promise<GenerateCopiesResult> {
  await delay(900);
  return { variants: DEMO_COPY_VARIANTS };
}

export interface CreativeSetInput {
  accountDbId: string;
  producto: string;
  descripcion?: string;
  precio?: string;
  videoNames?: string[];
  indicacion?: string;
  evitar?: CreativeVariant[];
}
export interface CreativeSetResult {
  variants: CreativeVariant[];
  error?: string;
}
export async function generateCreativeVariants(input: CreativeSetInput): Promise<CreativeSetResult> {
  await delay(900);
  // "Otra vuelta": rotamos el orden para que se sienta distinto.
  const n = (input.evitar?.length ?? 0) % DEMO_AI_VARIANTS.length;
  const rotated = [...DEMO_AI_VARIANTS.slice(n), ...DEMO_AI_VARIANTS.slice(0, n)];
  return { variants: rotated };
}

// ---------- Brief de marca ----------
export async function getBrandBrief(): Promise<string> {
  return brandBrief;
}
export async function updateBrandBrief(brief: string): Promise<MutationResult> {
  brandBrief = brief.trim();
  return ok;
}

export async function checkInstagramIdentity(_accountDbId: string): Promise<boolean> {
  return true;
}

// ---------- Drive simulado ----------
export async function browseDrive(folderId?: string): Promise<DriveListing> {
  await delay(400);
  return structuredClone(DEMO_DRIVE[folderId ?? "root"] ?? { folders: [], videos: [] });
}

// ---------- estructura "real" simulada de Meta ----------
export async function listRealCampaigns(_accountDbId: string): Promise<RealCampaign[]> {
  await delay(300);
  return structuredClone(DEMO_REAL_CAMPAIGNS);
}
export async function listRealAdSets(campaignId: string): Promise<RealAdSet[]> {
  await delay(300);
  return structuredClone(DEMO_REAL_ADSETS[campaignId] ?? []);
}
export async function listRealPages(): Promise<RealPage[]> {
  return structuredClone(DEMO_PAGES);
}

// ---------- creación simulada de anuncios (Drive -> "Meta") ----------
export interface CreateRealAdsInput {
  accountDbId: string;
  campaignId: string;
  campaignName: string;
  adsetId: string;
  adsetName: string;
  pageId: string;
  productId: string;
  link: string;
  videos: { driveFileId: string; name: string; isImage?: boolean }[];
  title?: string;
  linkDescription?: string;
  ctaType?: string;
  advantagePlus?: boolean;
  copy?: string;
  phoneNumber?: string;
  placement?: {
    feed: { driveFileId: string; name: string };
    vertical: { driveFileId: string; name: string };
  };
}
export interface CreateRealAdsResult {
  created: Ad[];
  errors: { video: string; message: string }[];
}

export async function createAdsFromDrive(input: CreateRealAdsInput): Promise<CreateRealAdsResult> {
  await delay(1200);
  const product = state.products.find((p) => p.id === input.productId);
  const copy = input.copy?.trim() || product?.copyTemplate || "Anuncio de demostración";
  const created: Ad[] = [];

  const make = (name: string, seed: string): Ad => ({
    id: nid("ad"),
    adAccountId: input.accountDbId,
    campaignId: input.campaignId,
    campaignName: input.campaignName,
    adsetId: input.adsetId,
    adsetName: input.adsetName,
    videoId: "",
    productId: input.productId,
    metaAdId: nid("meta"),
    name,
    copy,
    status: "paused",
    createdAt: new Date().toISOString(),
    dailyBudget: 0,
    metrics: { spend: 0, impressions: 0, clicks: 0, ctr: 0, cpa: 0, roas: 0, purchases: 0 },
    thumbnailUrl: `https://picsum.photos/seed/${seed}/480/600`,
    videoUrl: null,
    learningStatus: null,
  });

  const base = product?.name ?? "Anuncio";
  if (input.placement) {
    created.push(make(`${base} · ${input.placement.feed.name.replace(/\.[^.]+$/, "")} (FB/IG)`, `new_${idSeq}`));
  } else {
    for (const v of input.videos) {
      created.push(make(`${base} · ${v.name.replace(/\.[^.]+$/, "")}`, `new_${idSeq}`));
    }
  }
  state.ads = [...created, ...state.ads];
  return { created, errors: [] };
}
