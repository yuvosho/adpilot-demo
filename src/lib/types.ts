// Tipos de dominio de AdPilot.
// Modelan las entidades del SPEC (sección 5) que en producción vivirían en Postgres/Supabase.

export type Currency = "ARS" | "USD";
export type Plan = "starter" | "pro" | "agency";

export type ConnectionStatus = "connected" | "disconnected" | "error";

export interface AdAccount {
  id: string;
  metaAccountId: string;
  name: string;
  currency: Currency;
  status: ConnectionStatus;
  /** En producción estaría cifrado en la DB y nunca llegaría al cliente. */
  tokenExpiresAt: string;
  // Objetivos del negocio (M1 del blueprint) — la base de semáforos y pacing.
  monthlyBudget?: number | null;
  targetCpa?: number | null;
  targetRoas?: number | null;
  marginPct?: number | null;
  aov?: number | null;
  /** Piloto automático persistente: el job 24/7 corre el motor para esta cuenta. */
  automationEnabled?: boolean;
}

/** Objetivos editables de una cuenta. */
export interface AccountGoals {
  monthlyBudget: number | null;
  targetCpa: number | null;
  targetRoas: number | null;
  marginPct: number | null;
  aov: number | null;
}

export interface DriveConnection {
  connected: boolean;
  googleEmail: string | null;
  expiresAt: string | null;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  /** Template con variables, p.ej. "{producto} con envío gratis 🚀 a solo {precio}". */
  copyTemplate: string;
  defaultCta: string;
  /** Variables disponibles para el template (clave -> valor de ejemplo). */
  variables: Record<string, string>;
  /** Link de destino del producto (se precarga al crear anuncios). Opcional. */
  link?: string | null;
}

export type UploadStatus = "pending" | "uploading" | "uploaded" | "error";

export interface DriveVideo {
  id: string;
  driveFileId: string;
  name: string;
  thumbnailUrl: string;
  durationSec: number;
  sizeMb: number;
  uploadStatus: UploadStatus;
  metaVideoId: string | null;
  /** true si el archivo es una imagen (no un video) → anuncio de foto. */
  isImage?: boolean;
}

export type AdStatus = "active" | "paused" | "error" | "pending" | "archived";

export interface AdMetrics {
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number; // %
  cpa: number; // costo por adquisición (compra)
  roas: number; // return on ad spend
  purchases: number;
  // Métricas pro (blueprint M9) — opcionales: datos viejos pueden no tenerlas.
  reach?: number;
  frequency?: number; // impresiones / alcance; >3 = fatiga
  cpm?: number;
  linkClicks?: number; // clics en el enlace (CTR link = linkClicks/impresiones)
  lpv?: number; // landing page views
  atc?: number; // add to cart
  ic?: number; // initiate checkout
  video3s?: number; // reproducciones de 3s (hook)
  thruplay?: number; // ThruPlays (hold)
}

export interface Ad {
  id: string;
  adAccountId: string;
  campaignId: string;
  campaignName: string;
  adsetId: string;
  adsetName: string;
  videoId: string;
  productId: string;
  metaAdId: string;
  name: string;
  copy: string;
  status: AdStatus;
  createdAt: string;
  dailyBudget: number;
  metrics: AdMetrics;
  /** Miniatura del creativo (CDN de Meta). */
  thumbnailUrl?: string | null;
  /** URL del video del creativo (CDN de Meta; expira, se refresca en cada sync). */
  videoUrl?: string | null;
  /** Fase de aprendizaje real del adset: LEARNING | SUCCESS | FAIL (limitado). */
  learningStatus?: string | null;
}

// ---- Motor de reglas ----

export type RuleMetric =
  | "cpa"
  | "roas"
  | "ctr"
  | "spend"
  | "impressions"
  | "frequency"
  /** Días que lleva encendido el anuncio (desde createdAt). No usa ventana. */
  | "days_active";
export type RuleOperator = ">" | ">=" | "<" | "<=" | "==";

export interface RuleCondition {
  metric: RuleMetric;
  op: RuleOperator;
  value: number;
  /**
   * Ventana en días sobre la que se mide la métrica de rendimiento:
   *  - 0 = el período global elegido en la topbar (snapshot actual).
   *  - N>0 = los últimos N días (requiere histórico diario; si todavía no hay, cae al snapshot).
   * Se ignora para `days_active` (que mide antigüedad, no una ventana).
   */
  windowDays: number;
}

export type RuleActionType = "pause" | "scale" | "notify";

export interface RuleAction {
  type: RuleActionType;
  /** Para "scale": porcentaje de aumento de presupuesto. */
  budgetPct?: number;
}

export type LogicOp = "AND" | "OR";

export interface AutomationRule {
  id: string;
  adAccountId: string;
  name: string;
  enabled: boolean;
  logic: LogicOp;
  conditions: RuleCondition[];
  action: RuleAction;
  schedule: "hourly" | "every_3h" | "daily";
  createdAt: string;
  /** Si está, la regla solo aplica a anuncios de esta campaña (si no, toda la cuenta). */
  campaignId?: string | null;
  campaignName?: string | null;
}

export interface RuleExecution {
  id: string;
  ruleId: string;
  ruleName: string;
  adId: string;
  adName: string;
  triggeredAt: string;
  actionTaken: string;
  result: "success" | "skipped" | "error" | "dry-run";
  details: string;
}

// ---- Programación y alertas ----

export type ScheduledTargetType = "ad" | "adset";
export type ScheduledChangeType = "activate" | "pause" | "set_budget";

export interface ScheduledChange {
  id: string;
  targetType: ScheduledTargetType;
  targetId: string;
  targetName: string;
  changeType: ScheduledChangeType;
  budget?: number;
  runAt: string;
  status: "pending" | "done" | "cancelled";
}

export interface Alert {
  id: string;
  adId: string;
  adName: string;
  type:
    | "cpa_high"
    | "roas_low"
    | "budget_spent"
    | "rule_triggered"
    | "fatigue"
    | "ad_issue";
  message: string;
  createdAt: string;
  read: boolean;
}

export interface Subscription {
  plan: Plan;
  status: "active" | "trialing" | "none";
  currentPeriodEnd: string | null;
}
