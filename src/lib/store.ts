"use client";

import { create } from "zustand";
import type {
  Ad,
  AdAccount,
  Alert,
  AutomationRule,
  DriveConnection,
  Plan,
  Product,
  RuleExecution,
  ScheduledChange,
  Subscription,
} from "@/lib/types";
import { generateCopyForProduct } from "@/lib/copies";
import * as actions from "@/app/actions";
import type { UserData } from "@/lib/data";
import { DEFAULT_PERIOD, type PeriodValue } from "@/lib/periods";

const PERIOD_STORAGE_KEY = "adpilot-period";

let idSeq = 1;
function uid(prefix: string) {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq}`;
}
function freshMetrics(): Ad["metrics"] {
  return { spend: 0, impressions: 0, clicks: 0, ctr: 0, cpa: 0, roas: 0, purchases: 0 };
}

const emptyDrive: DriveConnection = { connected: false, googleEmail: null, expiresAt: null };
const emptySubscription: Subscription = { plan: "starter", status: "none", currentPeriodEnd: null };

export interface CreateAdsArgs {
  videoIds: string[];
  productId: string;
  adAccountId: string;
  campaignId: string;
  campaignName: string;
  adsetId: string;
  adsetName: string;
  videoNames: Record<string, string>;
}

export interface RunEngineResult {
  executions: RuleExecution[];
  dryRun: boolean;
}

interface StoreState {
  loaded: boolean;
  accounts: AdAccount[];
  activeAccountId: string;
  drive: DriveConnection;
  products: Product[];
  ads: Ad[];
  rules: AutomationRule[];
  executions: RuleExecution[];
  scheduled: ScheduledChange[];
  alerts: Alert[];
  subscription: Subscription;
  autopilot: boolean;
  /** Período del cual se extraen las métricas (date_preset de Meta). */
  period: PeriodValue;
  /** Última sincronización con Meta (ISO) — para mostrar frescura de datos. */
  lastSyncAt: string | null;
  syncing: boolean;

  hydrate: (data: UserData) => void;
  refresh: () => Promise<void>;
  setPeriod: (p: PeriodValue) => Promise<void>;

  setActiveAccount: (id: string) => void;
  setAccountStatus: (id: string, status: AdAccount["status"]) => void;
  toggleDrive: () => void;

  addProduct: (p: Omit<Product, "id">) => Promise<void>;
  updateProduct: (id: string, patch: Omit<Product, "id">) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;

  setAdStatus: (id: string, status: Ad["status"]) => Promise<void>;
  setAdBudget: (id: string, dailyBudget: number) => Promise<void>;
  renameAd: (id: string, name: string) => Promise<void>;
  deleteAd: (id: string) => Promise<void>;
  duplicateAd: (id: string, message?: string) => Promise<string | null>;

  addRule: (r: Omit<AutomationRule, "id" | "createdAt">) => Promise<void>;
  toggleRule: (id: string) => Promise<void>;
  deleteRule: (id: string) => Promise<void>;
  runEngine: (accountId: string, opts?: { dryRun?: boolean }) => Promise<RunEngineResult>;
  syncInsights: (accountId: string) => Promise<number>;
  setAutopilot: (on: boolean) => void;

  addScheduled: (s: Omit<ScheduledChange, "id" | "status">) => void;
  runScheduled: (id: string) => void;
  cancelScheduled: (id: string) => void;

  markAlertRead: (id: string) => Promise<void>;
  markAllAlertsRead: () => Promise<void>;
  setPlan: (plan: Plan) => Promise<void>;
}

export const useStore = create<StoreState>((set, get) => ({
  loaded: false,
  accounts: [],
  activeAccountId: "",
  drive: emptyDrive,
  products: [],
  ads: [],
  rules: [],
  executions: [],
  scheduled: [],
  alerts: [],
  subscription: emptySubscription,
  autopilot: false,
  period: DEFAULT_PERIOD,
  lastSyncAt: null,
  syncing: false,

  hydrate: (data) =>
    set((s) => {
      const activeAccountId =
        data.accounts.find((a) => a.id === s.activeAccountId)?.id ?? data.accounts[0]?.id ?? "";
      const active = data.accounts.find((a) => a.id === activeAccountId);
      return {
      loaded: true,
      accounts: data.accounts,
      activeAccountId,
      // El toggle del piloto refleja el flag persistido de la cuenta activa.
      autopilot: active?.automationEnabled ?? false,
      drive: data.drive,
      products: data.products,
      ads: data.ads,
      rules: data.rules,
      executions: data.executions,
      scheduled: data.scheduled,
      alerts: data.alerts,
      subscription: data.subscription,
      };
    }),

  refresh: async () => {
    const data = await actions.loadData();
    get().hydrate(data);
  },

  setActiveAccount: (id) => set({ activeAccountId: id }),

  setAccountStatus: async (id, status) => {
    set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, status } : a)) }));
    await actions.setAccountStatus(id, status);
  },

  // La conexión de Drive es real (vía login con Google); este toggle es cosmético.
  toggleDrive: () => set((s) => ({ drive: s.drive.connected ? emptyDrive : s.drive })),

  addProduct: async (p) => {
    const created = await actions.createProduct(p);
    set((s) => ({ products: [...s.products, created] }));
  },
  updateProduct: async (id, patch) => {
    set((s) => ({ products: s.products.map((p) => (p.id === id ? { ...patch, id } : p)) }));
    await actions.updateProduct(id, patch);
  },
  deleteProduct: async (id) => {
    set((s) => ({ products: s.products.filter((p) => p.id !== id) }));
    await actions.deleteProduct(id);
  },

  setAdStatus: async (id, status) => {
    const res = await actions.setAdStatus(id, status);
    if (!res.ok) throw new Error(res.error ?? "Meta rechazó el cambio");
    set((s) => ({ ads: s.ads.map((a) => (a.id === id ? { ...a, status } : a)) }));
  },
  setAdBudget: async (id, dailyBudget) => {
    const res = await actions.setAdBudget(id, dailyBudget);
    if (!res.ok) throw new Error(res.error ?? "Meta rechazó el cambio");
    set((s) => ({ ads: s.ads.map((a) => (a.id === id ? { ...a, dailyBudget } : a)) }));
  },

  renameAd: async (id, name) => {
    const res = await actions.renameAd(id, name);
    if (!res.ok) throw new Error(res.error ?? "Meta rechazó el cambio");
    set((s) => ({ ads: s.ads.map((a) => (a.id === id ? { ...a, name: name.trim() } : a)) }));
  },

  deleteAd: async (id) => {
    const res = await actions.deleteAd(id);
    if (!res.ok) throw new Error(res.error ?? "No se pudo eliminar");
    set((s) => ({ ads: s.ads.filter((a) => a.id !== id) }));
  },

  duplicateAd: async (id, message) => {
    const res = await actions.duplicateAd(id, message);
    if (!res.ok) throw new Error(res.error ?? "No se pudo duplicar");
    await get().refresh();
    return res.movedTo ?? null;
  },

  addRule: async (r) => {
    const created = await actions.createRule(r);
    set((s) => ({ rules: [...s.rules, created] }));
  },
  toggleRule: async (id) => {
    set((s) => ({ rules: s.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) }));
    await actions.toggleRule(id);
  },
  deleteRule: async (id) => {
    set((s) => ({ rules: s.rules.filter((r) => r.id !== id) }));
    await actions.deleteRule(id);
  },

  // Motor de reglas REAL: ahora corre SERVER-SIDE (mismo motor que el job 24/7),
  // con ventanas reales sobre el histórico diario. La UI solo dispara y refresca.
  runEngine: async (accountId, opts) => {
    const res = await actions
      .runEngineNow(accountId, opts)
      .catch(() => ({ executions: [] as RuleExecution[], dryRun: opts?.dryRun ?? false }));
    if (res.dryRun) {
      // Dry-run: no se persiste; lo mostramos arriba del log para vista previa.
      set((s) => ({ executions: [...res.executions, ...s.executions] }));
    } else if (res.executions.length > 0) {
      await get().refresh(); // las ejecuciones reales ya se guardaron server-side
    }
    return { executions: res.executions, dryRun: res.dryRun };
  },

  // Sincroniza métricas REALES desde Meta (para el período elegido) y recarga.
  syncInsights: async () => {
    set({ syncing: true });
    try {
      const res = await actions.syncMeta(get().period).catch(() => ({ accounts: 0, ads: 0 }));
      await get().refresh();
      if (res.ads > 0) set({ lastSyncAt: new Date().toISOString() });
      return res.ads;
    } finally {
      set({ syncing: false });
    }
  },

  // Cambia el período: sync rápido SOLO de métricas (estructura y videos no
  // cambian con el período) + recarga. Con caché, volver a un período reciente
  // es casi instantáneo.
  setPeriod: async (p) => {
    set({ period: p, syncing: true });
    try {
      localStorage.setItem(PERIOD_STORAGE_KEY, p);
    } catch {
      // sin localStorage: el período vive solo en memoria
    }
    try {
      await actions.syncMeta(p, "metrics").catch(() => ({ accounts: 0, ads: 0 }));
      await get().refresh();
      set({ lastSyncAt: new Date().toISOString() });
    } finally {
      set({ syncing: false });
    }
  },

  setAutopilot: (on) => {
    const accId = get().activeAccountId;
    set((s) => ({
      autopilot: on,
      accounts: s.accounts.map((a) => (a.id === accId ? { ...a, automationEnabled: on } : a)),
    }));
    // Persistimos el flag para que el job 24/7 también lo respete (sin pestaña).
    if (accId) actions.setAutomationEnabled(accId, on).catch(() => {});
  },

  addScheduled: (s0) =>
    set((s) => ({
      scheduled: [
        ...s.scheduled,
        { ...s0, runAt: s0.runAt || new Date(Date.now() + 86_400_000).toISOString(), id: uid("sch"), status: "pending" },
      ],
    })),
  runScheduled: (id) =>
    set((s) => ({ scheduled: s.scheduled.map((c) => (c.id === id ? { ...c, status: "done" } : c)) })),
  cancelScheduled: (id) =>
    set((s) => ({ scheduled: s.scheduled.map((c) => (c.id === id ? { ...c, status: "cancelled" } : c)) })),

  markAlertRead: async (id) => {
    set((s) => ({ alerts: s.alerts.map((a) => (a.id === id ? { ...a, read: true } : a)) }));
    await actions.markAlertRead(id);
  },
  markAllAlertsRead: async () => {
    set((s) => ({ alerts: s.alerts.map((a) => ({ ...a, read: true })) }));
    await actions.markAllAlertsRead();
  },
  setPlan: async (plan) => {
    set((s) => ({ subscription: { ...s.subscription, plan, status: "active" } }));
    await actions.setPlan(plan);
  },
}));
