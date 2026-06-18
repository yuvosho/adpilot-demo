// Datos 100% INVENTADOS para la demo pública (sin backend, sin Meta, sin base de datos).
// Una tienda ficticia "Tienda Demo" de artículos para el hogar y la cocina.
// Todo vive en memoria del navegador; recargar la página resetea la demo.

import type { UserData } from "@/lib/data";
import type { RealCampaign, RealAdSet, RealPage } from "@/lib/meta-api";
import type { DriveListing } from "@/lib/google-api";
import type { CopyVariant, CreativeVariant } from "@/lib/ai-copy";
import type { Ad } from "@/lib/types";

const img = (seed: string) => `https://picsum.photos/seed/${seed}/480/600`;

function metrics(spend: number, roas: number, purchases: number, ctr: number, extra?: Partial<Ad["metrics"]>): Ad["metrics"] {
  const revenue = spend * roas;
  const cpa = purchases > 0 ? Math.round(spend / purchases) : 0;
  return {
    spend,
    impressions: Math.round(spend * 18),
    clicks: Math.round(spend * 18 * (ctr / 100)),
    ctr,
    cpa,
    roas,
    purchases,
    reach: Math.round(spend * 12),
    frequency: Number((1 + spend / 50000).toFixed(2)),
    cpm: Math.round((spend / (spend * 18)) * 1000),
    linkClicks: Math.round(spend * 18 * (ctr / 100) * 0.8),
    ...extra,
    // revenue implícito en roas; lo dejamos por claridad de cálculo
  } as Ad["metrics"] & { revenue?: number };
}

const ACCOUNT_ID = "acc_demo";

export const DEMO_BRAND_BRIEF = `Marca: Tienda Demo — bazar online de artículos para el hogar y la cocina, con foco en productos que resuelven problemas cotidianos.
Producto estrella: afilador de cuchillos (recupera el filo en segundos, sin ser experto).
Público: gente que cocina en casa, valora lo práctico y el buen precio; compra por impulso desde el celular.
Diferenciales: practicidad, resultado inmediato y visible, envíos a todo el país, cuotas.
Tono: cercano y directo, como un amigo que sabe de cocina. Sin tecnicismos ni promesas vacías.`;

const products = [
  {
    id: "prod_afilador",
    name: "Afilador de cuchillos Pro",
    description: "Recupera el filo de cualquier cuchillo en segundos, sin experiencia.",
    copyTemplate: "{producto} 🔪 Recuperá el filo en segundos. Envío gratis a solo {precio}. {cta}",
    defaultCta: "SHOP_NOW",
    variables: { producto: "Afilador Pro", precio: "$14.999" },
    link: "https://tienda-demo.com/afilador",
  },
  {
    id: "prod_organizador",
    name: "Organizador modular de cocina",
    description: "Ordená alacenas y cajones con módulos apilables que aprovechan cada cm.",
    copyTemplate: "Tu cocina ordenada de una vez por todas con el {producto}. Desde {precio}. {cta}",
    defaultCta: "SHOP_NOW",
    variables: { producto: "Organizador Modular", precio: "$9.999" },
    link: "https://tienda-demo.com/organizador",
  },
  {
    id: "prod_tabla",
    name: "Tabla de bambú con jugera",
    description: "Tabla de bambú resistente con canal para jugos y compartimento extraíble.",
    copyTemplate: "Cortá, serví y limpiá fácil con la {producto} 🌿 {precio}. {cta}",
    defaultCta: "LEARN_MORE",
    variables: { producto: "Tabla de Bambú", precio: "$12.500" },
    link: "https://tienda-demo.com/tabla-bambu",
  },
  {
    id: "prod_termo",
    name: "Termo cebador 1L",
    description: "Mantiene el agua a temperatura de mate por 24h. Pico cebador anti-derrame.",
    copyTemplate: "Mate listo todo el día con el {producto} ☕ {precio} con envío gratis. {cta}",
    defaultCta: "SHOP_NOW",
    variables: { producto: "Termo Cebador", precio: "$24.900" },
    link: "https://tienda-demo.com/termo",
  },
];

const CAMP_PROSPECTING = { id: "23851000001", name: "Prospecting · Afilador" };
const CAMP_RETARGETING = { id: "23851000002", name: "Retargeting · Cocina" };
const ADSET_PROSP_BROAD = { id: "23851100001", name: "Broad 25-55 · AR" };
const ADSET_PROSP_INT = { id: "23851100002", name: "Intereses Cocina · AR" };
const ADSET_RET_7D = { id: "23851100003", name: "Visitantes 7 días" };

function ad(
  id: string,
  name: string,
  productId: string,
  camp: { id: string; name: string },
  adset: { id: string; name: string },
  status: Ad["status"],
  m: Ad["metrics"],
  createdAt: string,
  dailyBudget: number,
  seed: string,
  copy: string,
  learningStatus?: string | null,
): Ad {
  return {
    id,
    adAccountId: ACCOUNT_ID,
    campaignId: camp.id,
    campaignName: camp.name,
    adsetId: adset.id,
    adsetName: adset.name,
    videoId: "",
    productId,
    metaAdId: `meta_${id}`,
    name,
    copy,
    status,
    createdAt,
    dailyBudget,
    metrics: m,
    thumbnailUrl: img(seed),
    videoUrl: null,
    learningStatus: learningStatus ?? null,
  };
}

const ads: Ad[] = [
  ad("ad_01", "Afilador · demo cocina", "prod_afilador", CAMP_PROSPECTING, ADSET_PROSP_BROAD, "active",
    metrics(182400, 4.1, 58, 1.9), "2026-04-12T10:00:00.000Z", 6000, "knife1",
    "Afilador Pro 🔪 Recuperá el filo en segundos. Envío gratis a solo $14.999. ¡Pedilo ya!", "SUCCESS"),
  ad("ad_02", "Afilador · antes y después", "prod_afilador", CAMP_PROSPECTING, ADSET_PROSP_INT, "active",
    metrics(96500, 3.4, 27, 1.6), "2026-04-20T10:00:00.000Z", 5000, "knife2",
    "Mirá el antes y después: cuchillos como nuevos en 10 segundos. Envío gratis.", "SUCCESS"),
  ad("ad_03", "Afilador · testimonial", "prod_afilador", CAMP_PROSPECTING, ADSET_PROSP_BROAD, "active",
    metrics(54200, 0.8, 6, 0.9), "2026-05-28T10:00:00.000Z", 4000, "knife3",
    "“No lo podía creer, quedaron filosos otra vez”. Probá el Afilador Pro.", "FAIL"),
  ad("ad_04", "Organizador · unboxing", "prod_organizador", CAMP_PROSPECTING, ADSET_PROSP_INT, "active",
    metrics(73800, 2.7, 21, 1.4), "2026-05-02T10:00:00.000Z", 4500, "kitchen1",
    "Tu cocina ordenada de una vez por todas con el Organizador Modular. Desde $9.999.", "SUCCESS"),
  ad("ad_05", "Organizador · alacena", "prod_organizador", CAMP_PROSPECTING, ADSET_PROSP_BROAD, "paused",
    metrics(41200, 1.1, 7, 1.0), "2026-05-10T10:00:00.000Z", 3500, "kitchen2",
    "Aprovechá cada centímetro de tu alacena. Módulos apilables.", null),
  ad("ad_06", "Tabla bambú · lifestyle", "prod_tabla", CAMP_PROSPECTING, ADSET_PROSP_INT, "active",
    metrics(38900, 3.9, 14, 2.1), "2026-05-15T10:00:00.000Z", 3000, "wood1",
    "Cortá, serví y limpiá fácil con la Tabla de Bambú 🌿 $12.500.", "SUCCESS"),
  ad("ad_07", "Termo · mate todo el día", "prod_termo", CAMP_PROSPECTING, ADSET_PROSP_BROAD, "active",
    metrics(61500, 2.2, 13, 1.3), "2026-05-22T10:00:00.000Z", 4000, "mate1",
    "Mate listo todo el día con el Termo Cebador ☕ $24.900 con envío gratis.", "LEARNING"),
  ad("ad_08", "Afilador · retargeting carrito", "prod_afilador", CAMP_RETARGETING, ADSET_RET_7D, "active",
    metrics(28400, 6.8, 22, 3.4), "2026-04-28T10:00:00.000Z", 2500, "knife4",
    "¿Te quedó en el carrito? Llevate el Afilador Pro con envío gratis hoy.", "SUCCESS"),
  ad("ad_09", "Cocina · combo retargeting", "prod_organizador", CAMP_RETARGETING, ADSET_RET_7D, "active",
    metrics(19800, 5.1, 12, 2.9), "2026-05-30T10:00:00.000Z", 2000, "kitchen3",
    "Volvé y completá tu cocina: organizador + tabla con descuento.", "SUCCESS"),
  ad("ad_10", "Termo · oferta flash", "prod_termo", CAMP_RETARGETING, ADSET_RET_7D, "paused",
    metrics(12300, 1.6, 4, 1.1), "2026-06-01T10:00:00.000Z", 1800, "mate2",
    "Última oportunidad: Termo Cebador con 20% off por 48hs.", null),
  ad("ad_11", "Afilador · creativo viejo", "prod_afilador", CAMP_PROSPECTING, ADSET_PROSP_BROAD, "archived",
    metrics(8900, 0.6, 1, 0.7), "2026-03-08T10:00:00.000Z", 0, "knife5",
    "Afilá tus cuchillos sin complicarte. (creativo anterior)", null),
  ad("ad_12", "Tabla bambú · nuevo", "prod_tabla", CAMP_PROSPECTING, ADSET_PROSP_INT, "pending",
    metrics(0, 0, 0, 0), "2026-06-14T10:00:00.000Z", 3000, "wood2",
    "Nueva tabla de bambú con jugera. Próximamente.", null),
];

const rules: UserData["rules"] = [
  {
    id: "rule_pause",
    adAccountId: ACCOUNT_ID,
    name: "Apagá lo que no rinde",
    enabled: true,
    logic: "AND",
    conditions: [
      { metric: "roas", op: "<", value: 1, windowDays: 7 },
      { metric: "days_active", op: ">=", value: 5, windowDays: 0 },
    ],
    action: { type: "pause" },
    schedule: "daily",
    createdAt: "2026-04-01T10:00:00.000Z",
    campaignId: null,
    campaignName: null,
  },
  {
    id: "rule_scale",
    adAccountId: ACCOUNT_ID,
    name: "Escalá los ganadores",
    enabled: true,
    logic: "AND",
    conditions: [
      { metric: "roas", op: ">", value: 3, windowDays: 7 },
      { metric: "spend", op: ">", value: 20000, windowDays: 7 },
    ],
    action: { type: "scale", budgetPct: 20 },
    schedule: "daily",
    createdAt: "2026-04-05T10:00:00.000Z",
    campaignId: null,
    campaignName: null,
  },
  {
    id: "rule_fatigue",
    adAccountId: ACCOUNT_ID,
    name: "Avisá si hay fatiga",
    enabled: false,
    logic: "AND",
    conditions: [{ metric: "frequency", op: ">=", value: 3, windowDays: 7 }],
    action: { type: "notify" },
    schedule: "daily",
    createdAt: "2026-05-01T10:00:00.000Z",
    campaignId: null,
    campaignName: null,
  },
];

const executions: UserData["executions"] = [
  {
    id: "exec_1", ruleId: "rule_scale", ruleName: "Escalá los ganadores", adId: "ad_01",
    adName: "Afilador · demo cocina", triggeredAt: "2026-06-15T08:00:00.000Z",
    actionTaken: "Subió presupuesto +20% (de $5.000 a $6.000)", result: "success",
    details: "roas=4.1 > 3 y spend=$182.400 > $20.000 en 7 días",
  },
  {
    id: "exec_2", ruleId: "rule_pause", ruleName: "Apagá lo que no rinde", adId: "ad_03",
    adName: "Afilador · testimonial", triggeredAt: "2026-06-15T08:00:00.000Z",
    actionTaken: "Pausó el anuncio", result: "success",
    details: "roas=0.8 < 1 y días encendido=18 ≥ 5",
  },
  {
    id: "exec_3", ruleId: "rule_scale", ruleName: "Escalá los ganadores", adId: "ad_08",
    adName: "Afilador · retargeting carrito", triggeredAt: "2026-06-14T08:00:00.000Z",
    actionTaken: "Sin cambios", result: "skipped",
    details: "roas=6.8 > 3 pero spend=$28.400 (ok); ya estaba en presupuesto objetivo",
  },
];

const alerts: UserData["alerts"] = [
  {
    id: "alert_1", adId: "ad_03", adName: "Afilador · testimonial", type: "roas_low",
    message: "ROAS 0.8x por debajo del objetivo (2.5x). Considerá pausar o cambiar el creativo.",
    createdAt: "2026-06-15T09:00:00.000Z", read: false,
  },
  {
    id: "alert_2", adId: "ad_07", adName: "Termo · mate todo el día", type: "cpa_high",
    message: "CPA $4.731 por encima del objetivo ($9.000)… ojo que viene subiendo.",
    createdAt: "2026-06-14T09:00:00.000Z", read: false,
  },
  {
    id: "alert_3", adId: "ad_01", adName: "Afilador · demo cocina", type: "rule_triggered",
    message: "La regla 'Escalá los ganadores' subió el presupuesto +20%.",
    createdAt: "2026-06-15T08:01:00.000Z", read: true,
  },
  {
    id: "alert_4", adId: "ad_05", adName: "Organizador · alacena", type: "fatigue",
    message: "Frecuencia 3.2: el público ya vio mucho este anuncio. Refrescá el creativo.",
    createdAt: "2026-06-13T09:00:00.000Z", read: true,
  },
];

const scheduled: UserData["scheduled"] = [
  {
    id: "sch_1", targetType: "ad", targetId: "ad_12", targetName: "Tabla bambú · nuevo",
    changeType: "activate", runAt: "2026-06-20T12:00:00.000Z", status: "pending",
  },
  {
    id: "sch_2", targetType: "ad", targetId: "ad_10", targetName: "Termo · oferta flash",
    changeType: "set_budget", budget: 3000, runAt: "2026-06-22T09:00:00.000Z", status: "pending",
  },
];

export const DEMO_DATA: UserData = {
  accounts: [
    {
      id: ACCOUNT_ID,
      metaAccountId: "act_1234567890",
      name: "Tienda Demo",
      currency: "ARS",
      status: "connected",
      tokenExpiresAt: "2026-12-31T00:00:00.000Z",
      monthlyBudget: 800000,
      targetCpa: 9000,
      targetRoas: 2.5,
      marginPct: 45,
      aov: 22000,
      automationEnabled: false,
    },
  ],
  drive: { connected: true, googleEmail: "demo@tienda-demo.com", expiresAt: "2026-12-31T00:00:00.000Z" },
  products,
  ads,
  rules,
  executions,
  scheduled,
  alerts,
  subscription: { plan: "pro", status: "active", currentPeriodEnd: "2026-12-31T00:00:00.000Z" },
};

// ---- Estructura "real" simulada para la pantalla de Subir y crear ----
export const DEMO_REAL_CAMPAIGNS: RealCampaign[] = [
  { id: CAMP_PROSPECTING.id, name: CAMP_PROSPECTING.name, objective: "OUTCOME_TRAFFIC", status: "ACTIVE", effective_status: "ACTIVE" },
  { id: CAMP_RETARGETING.id, name: CAMP_RETARGETING.name, objective: "OUTCOME_SALES", status: "ACTIVE", effective_status: "ACTIVE" },
];

export const DEMO_REAL_ADSETS: Record<string, RealAdSet[]> = {
  [CAMP_PROSPECTING.id]: [
    { id: ADSET_PROSP_BROAD.id, name: ADSET_PROSP_BROAD.name, daily_budget: "600000", status: "ACTIVE", campaign_id: CAMP_PROSPECTING.id, effective_status: "ACTIVE", destination_type: "WEBSITE" },
    { id: ADSET_PROSP_INT.id, name: ADSET_PROSP_INT.name, daily_budget: "450000", status: "ACTIVE", campaign_id: CAMP_PROSPECTING.id, effective_status: "ACTIVE", destination_type: "WEBSITE" },
  ],
  [CAMP_RETARGETING.id]: [
    { id: ADSET_RET_7D.id, name: ADSET_RET_7D.name, daily_budget: "250000", status: "ACTIVE", campaign_id: CAMP_RETARGETING.id, effective_status: "ACTIVE", destination_type: "WEBSITE" },
  ],
};

export const DEMO_PAGES: RealPage[] = [{ id: "page_demo_1", name: "Tienda Demo" }];

// Árbol campaña → adsets para la pantalla de Campañas.
type CampaignTreeNode = {
  id: string;
  name: string;
  status: string;
  objective: string;
  createdTime: string | null;
  dailyBudget: number | null;
  lifetimeBudget: number | null;
  adsets: { id: string; name: string; status: string; dailyBudget: number | null; destinationType: string | null }[];
};
export const DEMO_CAMPAIGN_TREE: CampaignTreeNode[] = [
  {
    id: CAMP_PROSPECTING.id, name: CAMP_PROSPECTING.name, status: "ACTIVE", objective: "OUTCOME_TRAFFIC",
    createdTime: "2026-04-01T10:00:00.000Z", dailyBudget: null, lifetimeBudget: null,
    adsets: [
      { id: ADSET_PROSP_BROAD.id, name: ADSET_PROSP_BROAD.name, status: "ACTIVE", dailyBudget: 6000, destinationType: "WEBSITE" },
      { id: ADSET_PROSP_INT.id, name: ADSET_PROSP_INT.name, status: "ACTIVE", dailyBudget: 4500, destinationType: "WEBSITE" },
    ],
  },
  {
    id: CAMP_RETARGETING.id, name: CAMP_RETARGETING.name, status: "ACTIVE", objective: "OUTCOME_SALES",
    createdTime: "2026-04-10T10:00:00.000Z", dailyBudget: 4500, lifetimeBudget: null,
    adsets: [
      { id: ADSET_RET_7D.id, name: ADSET_RET_7D.name, status: "ACTIVE", dailyBudget: null, destinationType: "WEBSITE" },
    ],
  },
];

// ---- Drive simulado (carpetas + archivos) ----
export const DEMO_DRIVE: Record<string, DriveListing> = {
  root: {
    folders: [
      { id: "folder_afilador", name: "Afilador" },
      { id: "folder_cocina", name: "Cocina" },
    ],
    videos: [
      { id: "dv_1", driveFileId: "dv_1", name: "afilador-demo.mp4", thumbnailUrl: img("dv1"), durationSec: 18, sizeMb: 24, uploadStatus: "pending", metaVideoId: null },
      { id: "dv_2", driveFileId: "dv_2", name: "afilador-vertical.mp4", thumbnailUrl: img("dv2"), durationSec: 15, sizeMb: 19, uploadStatus: "pending", metaVideoId: null },
      { id: "dv_3", driveFileId: "dv_3", name: "afilador-foto.jpg", thumbnailUrl: img("dv3"), durationSec: 0, sizeMb: 2, uploadStatus: "pending", metaVideoId: null, isImage: true },
    ],
  },
  folder_afilador: {
    folders: [],
    videos: [
      { id: "dv_4", driveFileId: "dv_4", name: "antes-despues.mp4", thumbnailUrl: img("dv4"), durationSec: 22, sizeMb: 31, uploadStatus: "pending", metaVideoId: null },
      { id: "dv_5", driveFileId: "dv_5", name: "testimonial.mp4", thumbnailUrl: img("dv5"), durationSec: 30, sizeMb: 42, uploadStatus: "pending", metaVideoId: null },
    ],
  },
  folder_cocina: {
    folders: [],
    videos: [
      { id: "dv_6", driveFileId: "dv_6", name: "organizador-unboxing.mp4", thumbnailUrl: img("dv6"), durationSec: 25, sizeMb: 36, uploadStatus: "pending", metaVideoId: null },
      { id: "dv_7", driveFileId: "dv_7", name: "tabla-lifestyle.jpg", thumbnailUrl: img("dv7"), durationSec: 0, sizeMb: 3, uploadStatus: "pending", metaVideoId: null, isImage: true },
    ],
  },
};

// ---- Variantes de IA simuladas (copywriting) ----
export const DEMO_AI_VARIANTS: CreativeVariant[] = [
  {
    angulo: "Problema → solución",
    texto: "¿Cansado de pelear con cuchillos que no cortan? 🔪 El Afilador Pro les devuelve el filo en 10 segundos, sin que seas un experto. Envío gratis a todo el país.",
    titulo: "Cuchillos filosos en 10 segundos",
    descripcionLink: "Envío gratis · 3 cuotas",
  },
  {
    angulo: "Prueba social",
    texto: "Más de 5.000 cocinas ya lo tienen. “Quedaron como nuevos”, dicen. Recuperá el filo de TODOS tus cuchillos con el Afilador Pro 👇",
    titulo: "El afilador que todos recomiendan",
    descripcionLink: "Llevátelo hoy",
  },
  {
    angulo: "Urgencia / oferta",
    texto: "Esta semana: Afilador Pro con envío gratis y 20% off. Filo profesional en casa, sin complicarte. Stock limitado ⏳",
    titulo: "20% off + envío gratis",
    descripcionLink: "Oferta por tiempo limitado",
  },
];

export const DEMO_COPY_VARIANTS: CopyVariant[] = DEMO_AI_VARIANTS.map((v) => ({ titulo: v.titulo, texto: v.texto }));
