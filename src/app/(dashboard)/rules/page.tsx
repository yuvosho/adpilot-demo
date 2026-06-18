"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { automationRuleSchema } from "@/lib/validation";
import { planActions } from "@/lib/rules/evaluate";
import type { LogicOp, RuleCondition, RuleMetric, RuleOperator, RuleActionType } from "@/lib/types";
import { PageHeader } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle, Button, IconButton, Input, Select, Label, Badge } from "@/components/ui";
import { Plus, Trash2, Play, Beaker, Workflow, X, Plane, Sparkles } from "lucide-react";

const METRICS: { value: RuleMetric; label: string; usesWindow: boolean }[] = [
  { value: "roas", label: "ROAS", usesWindow: true },
  { value: "cpa", label: "CPA", usesWindow: true },
  { value: "ctr", label: "CTR (%)", usesWindow: true },
  { value: "spend", label: "Inversión", usesWindow: true },
  { value: "impressions", label: "Impresiones", usesWindow: true },
  { value: "frequency", label: "Frecuencia (fatiga)", usesWindow: true },
  { value: "days_active", label: "Días encendido", usesWindow: false },
];
const OPS: RuleOperator[] = [">", ">=", "<", "<=", "=="];
const WINDOWS: { value: number; label: string }[] = [
  { value: 0, label: "del período de arriba" },
  { value: 1, label: "último día" },
  { value: 3, label: "últimos 3 días" },
  { value: 7, label: "últimos 7 días" },
  { value: 14, label: "últimos 14 días" },
  { value: 30, label: "últimos 30 días" },
];
const metricLabel = (m: RuleMetric) => METRICS.find((x) => x.value === m)?.label ?? m;
const metricUsesWindow = (m: RuleMetric) => METRICS.find((x) => x.value === m)?.usesWindow ?? true;
const windowLabel = (d: number) => WINDOWS.find((w) => w.value === d)?.label ?? `últimos ${d} días`;

/** Texto legible de una condición ("ROAS < 1 (últimos 7 días)" / "Días encendido ≥ 5"). */
function conditionText(c: RuleCondition): string {
  if (c.metric === "days_active") return `${metricLabel(c.metric)} ${c.op} ${c.value}`;
  const win = c.windowDays > 0 ? ` (${windowLabel(c.windowDays)})` : "";
  return `${metricLabel(c.metric)} ${c.op} ${c.value}${win}`;
}

type RuleDraft = {
  name: string;
  logic: LogicOp;
  conditions: RuleCondition[];
  action: { type: RuleActionType; budgetPct?: number };
  schedule: "hourly" | "every_3h" | "daily";
};

/** Plantillas con guardas de tiempo (reglas de oro del blueprint). */
const TEMPLATES: { label: string; desc: string; rule: RuleDraft }[] = [
  {
    label: "Stop-loss con paciencia",
    desc: "Pausa lo que pierde plata, pero recién cuando ya tuvo tiempo y gasto.",
    rule: {
      name: "Stop-loss con paciencia",
      logic: "AND",
      conditions: [
        { metric: "roas", op: "<", value: 1, windowDays: 7 },
        { metric: "days_active", op: ">=", value: 5, windowDays: 0 },
        { metric: "spend", op: ">=", value: 8000, windowDays: 0 },
      ],
      action: { type: "pause" },
      schedule: "daily",
    },
  },
  {
    label: "Escalar ganador",
    desc: "Sube +20% el presupuesto a lo que rinde y ya se probó unos días.",
    rule: {
      name: "Escalar ganador",
      logic: "AND",
      conditions: [
        { metric: "roas", op: ">=", value: 3, windowDays: 7 },
        { metric: "days_active", op: ">=", value: 3, windowDays: 0 },
      ],
      action: { type: "scale", budgetPct: 20 },
      schedule: "daily",
    },
  },
  {
    label: "Aviso de fatiga",
    desc: "Te avisa cuando un anuncio se quema (frecuencia alta) tras varios días.",
    rule: {
      name: "Aviso de fatiga",
      logic: "AND",
      conditions: [
        { metric: "frequency", op: ">", value: 3, windowDays: 0 },
        { metric: "days_active", op: ">=", value: 7, windowDays: 0 },
      ],
      action: { type: "notify" },
      schedule: "daily",
    },
  },
];

export default function RulesPage() {
  const rules = useStore((s) => s.rules);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const ads = useStore((s) => s.ads);
  const executions = useStore((s) => s.executions);
  const toggleRule = useStore((s) => s.toggleRule);
  const deleteRule = useStore((s) => s.deleteRule);
  const addRule = useStore((s) => s.addRule);
  const runEngine = useStore((s) => s.runEngine);
  const autopilot = useStore((s) => s.autopilot);
  const setAutopilot = useStore((s) => s.setAutopilot);

  const [showForm, setShowForm] = useState(false);
  const [template, setTemplate] = useState<RuleDraft | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  // "ahora" calculado una sola vez (no en cada render) para días encendido.
  const [now] = useState(() => Date.now());

  const accountRules = rules.filter((r) => r.adAccountId === activeAccountId);
  // Campañas de la cuenta activa, derivadas de los anuncios (para acotar reglas).
  const campaigns = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of ads) {
      if (a.adAccountId === activeAccountId && a.campaignId) {
        map.set(a.campaignId, a.campaignName || a.campaignId);
      }
    }
    return [...map].map(([id, name]) => ({ id, name }));
  }, [ads, activeAccountId]);
  const accountExecutions = useMemo(() => {
    const ruleIds = new Set(accountRules.map((r) => r.id));
    return executions.filter((e) => ruleIds.has(e.ruleId));
  }, [executions, accountRules]);

  async function handleRun(dryRun: boolean) {
    if (
      !dryRun &&
      !confirm(
        "El motor va a ejecutar acciones REALES en tu cuenta de Meta (pausar/escalar anuncios). ¿Continuar?",
      )
    )
      return;
    setBanner(dryRun ? "Simulando…" : "Ejecutando motor sobre tu cuenta real…");
    const { executions: execs } = await runEngine(activeAccountId, { dryRun });
    if (execs.length === 0) {
      setBanner("El motor corrió: ninguna regla disparó sobre los anuncios actuales.");
    } else {
      setBanner(
        `${dryRun ? "[Simulación] " : ""}El motor disparó ${execs.length} ${execs.length === 1 ? "acción" : "acciones"}.`,
      );
    }
    setTimeout(() => setBanner(null), 6000);
  }

  return (
    <div>
      <PageHeader
        title="Motor de automatización"
        subtitle="Definí reglas (condición → acción). El job programado las evalúa y pausa o escala anuncios solo."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant={autopilot ? "primary" : "outline"}
              onClick={() => setAutopilot(!autopilot)}
              title="Corre el motor 24/7 en el servidor (aunque cierres la pestaña) y también en vivo mientras la tenés abierta"
            >
              <Plane className="h-4 w-4" /> Piloto automático: {autopilot ? "ON" : "OFF"}
            </Button>
            <Button variant="outline" onClick={() => handleRun(true)}>
              <Beaker className="h-4 w-4" /> Dry-run
            </Button>
            <Button variant="outline" onClick={() => handleRun(false)}>
              <Play className="h-4 w-4" /> Correr motor
            </Button>
          </div>
        }
      />

      {autopilot && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
          <Plane className="h-4 w-4" />
          Piloto automático activo: el motor corre <b>24/7 en el servidor</b> (aunque cierres la
          pestaña) y también en vivo mientras la tenés abierta. Las acciones (pausar/escalar) se
          ejecutan de verdad.
        </div>
      )}

      {banner && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-primary/30 bg-primary-soft px-4 py-3 text-sm text-primary">
          {banner}
          <button onClick={() => setBanner(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {accountRules.map((rule) => {
            const willAffect = planActions(rule, ads, { now }).length;
            return (
              <Card key={rule.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold">{rule.name}</p>
                        <Badge tone={rule.enabled ? "success" : "neutral"}>
                          {rule.enabled ? "Activa" : "Pausada"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        Si{" "}
                        {rule.conditions.map((c, i) => (
                          <span key={i}>
                            {i > 0 && <span className="font-medium text-foreground"> {rule.logic === "AND" ? "y" : "o"} </span>}
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-foreground">
                              {conditionText(c)}
                            </span>
                          </span>
                        ))}{" "}
                        →{" "}
                        <span className="font-medium text-foreground">
                          {rule.action.type === "pause" && "pausar"}
                          {rule.action.type === "scale" && `escalar +${rule.action.budgetPct}%`}
                          {rule.action.type === "notify" && "notificar"}
                        </span>{" "}
                        · {rule.schedule}
                      </p>
                      <p className="mt-1 text-xs text-muted-soft">
                        {rule.campaignId
                          ? `Solo campaña: ${rule.campaignName ?? rule.campaignId}`
                          : "Todas las campañas de la cuenta"}
                      </p>
                      {rule.enabled && willAffect > 0 && (
                        <p className="mt-2 text-xs text-warning">
                          ⚠ Afectaría a {willAffect} anuncio(s) ahora mismo.
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button size="sm" variant="outline" onClick={() => toggleRule(rule.id)}>
                        {rule.enabled ? "Pausar" : "Activar"}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          if (confirm(`¿Eliminar la regla "${rule.name}"?`)) deleteRule(rule.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-danger" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {!showForm ? (
            <div className="space-y-3">
              <Button variant="outline" className="w-full" onClick={() => { setTemplate(null); setShowForm(true); }}>
                <Plus className="h-4 w-4" /> Nueva regla
              </Button>
              <div className="rounded-xl border border-primary/30 bg-primary-soft/30 p-3">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-primary">
                  <Sparkles className="h-3.5 w-3.5" /> Plantillas con guardas de tiempo
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {TEMPLATES.map((t) => (
                    <button
                      key={t.label}
                      onClick={() => { setTemplate(t.rule); setShowForm(true); }}
                      className="rounded-lg border bg-surface p-2.5 text-left transition hover:border-primary/50"
                    >
                      <p className="text-xs font-semibold">{t.label}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-muted">{t.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <RuleForm
              initial={template ?? undefined}
              campaigns={campaigns}
              onCancel={() => { setShowForm(false); setTemplate(null); }}
              onSave={(rule) => {
                addRule({ ...rule, adAccountId: activeAccountId });
                setShowForm(false);
                setTemplate(null);
              }}
            />
          )}
        </div>

        {/* Log de ejecuciones */}
        <Card className="h-fit">
          <CardHeader className="flex flex-row items-center gap-2">
            <Workflow className="h-4 w-4 text-muted" />
            <CardTitle>Log de ejecuciones</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {accountExecutions.length === 0 && (
              <p className="py-6 text-center text-sm text-muted">Todavía no hay ejecuciones.</p>
            )}
            {accountExecutions.slice(0, 20).map((e) => (
              <div key={e.id} className="rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate font-medium">{e.actionTaken}</p>
                  <Badge className="shrink-0" tone={e.result === "dry-run" ? "info" : e.result === "success" ? "success" : "neutral"}>
                    {e.result}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted">{e.ruleName}</p>
                <p className="mt-1 break-all font-mono text-[11px] text-muted-soft">{e.details}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ---- Constructor de reglas ----
function RuleForm({
  initial,
  campaigns,
  onSave,
  onCancel,
}: {
  initial?: RuleDraft;
  campaigns: { id: string; name: string }[];
  onSave: (rule: {
    name: string;
    enabled: boolean;
    logic: LogicOp;
    conditions: RuleCondition[];
    action: { type: RuleActionType; budgetPct?: number };
    schedule: "hourly" | "every_3h" | "daily";
    campaignId: string | null;
    campaignName: string | null;
  }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [logic, setLogic] = useState<LogicOp>(initial?.logic ?? "AND");
  const [conditions, setConditions] = useState<RuleCondition[]>(
    initial?.conditions ?? [{ metric: "roas", op: "<", value: 1, windowDays: 0 }],
  );
  const [actionType, setActionType] = useState<RuleActionType>(initial?.action.type ?? "pause");
  const [budgetPct, setBudgetPct] = useState(initial?.action.budgetPct ?? 20);
  const [schedule, setSchedule] = useState<"hourly" | "every_3h" | "daily">(initial?.schedule ?? "daily");
  const [campaignId, setCampaignId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  function updateCondition(i: number, patch: Partial<RuleCondition>) {
    setConditions((cs) => cs.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  }

  function submit() {
    const campaignName = campaignId ? campaigns.find((c) => c.id === campaignId)?.name ?? null : null;
    const candidate = {
      name,
      adAccountId: "x",
      enabled: true,
      logic,
      conditions,
      action: actionType === "scale" ? { type: actionType, budgetPct } : { type: actionType },
      schedule,
      campaignId: campaignId || null,
      campaignName,
    };
    const parsed = automationRuleSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Datos inválidos");
      return;
    }
    setError(null);
    onSave({
      name,
      enabled: true,
      logic,
      conditions,
      action: actionType === "scale" ? { type: actionType, budgetPct } : { type: actionType },
      schedule,
      campaignId: campaignId || null,
      campaignName,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nueva regla</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Nombre</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Pausar CPA alto" />
        </div>

        <div>
          <Label>Aplicar a</Label>
          <Select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            <option value="">Todas las campañas de la cuenta</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                Solo: {c.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <Label className="mb-0">Condiciones</Label>
            <Select
              value={logic}
              onChange={(e) => setLogic(e.target.value as LogicOp)}
              className="h-11 w-32 sm:h-8 sm:w-28"
            >
              <option value="AND">Todas (AND)</option>
              <option value="OR">Alguna (OR)</option>
            </Select>
          </div>
          <div className="space-y-2">
            {conditions.map((c, i) => (
              <div key={i} className="rounded-lg border p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Select
                    className="h-11 w-full min-w-0 sm:h-9 sm:w-auto sm:flex-1"
                    value={c.metric}
                    onChange={(e) => updateCondition(i, { metric: e.target.value as RuleMetric })}
                  >
                    {METRICS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </Select>
                  <Select
                    className="h-11 w-20 sm:h-9 sm:w-16"
                    value={c.op}
                    onChange={(e) => updateCondition(i, { op: e.target.value as RuleOperator })}
                  >
                    {OPS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </Select>
                  <Input
                    className="h-11 w-24 sm:h-9"
                    type="number"
                    inputMode="decimal"
                    value={c.value}
                    onChange={(e) => updateCondition(i, { value: Number(e.target.value) })}
                  />
                  {c.metric === "days_active" && <span className="text-xs text-muted">días</span>}
                  {conditions.length > 1 && (
                    <IconButton
                      onClick={() => setConditions((cs) => cs.filter((_, idx) => idx !== i))}
                      className="ml-auto hover:text-danger"
                      aria-label="Quitar condición"
                    >
                      <X className="h-4 w-4" />
                    </IconButton>
                  )}
                </div>
                {metricUsesWindow(c.metric) && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                    <span className="shrink-0">medido sobre:</span>
                    <Select
                      className="h-11 sm:h-8"
                      value={String(c.windowDays)}
                      onChange={(e) => updateCondition(i, { windowDays: Number(e.target.value) })}
                    >
                      {WINDOWS.map((w) => (
                        <option key={w.value} value={w.value}>
                          {w.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
            ))}
          </div>
          <button
            onClick={() =>
              setConditions((cs) => [...cs, { metric: "days_active", op: ">=", value: 5, windowDays: 0 }])
            }
            className="mt-2 flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <Plus className="h-3 w-3" /> Agregar condición
          </button>
          <p className="mt-2 text-[11px] leading-snug text-muted">
            💡 Tip: combiná una condición de rendimiento con una guarda de tiempo —
            ej. <b>ROAS &lt; 1</b> <b>y</b> <b>Días encendido ≥ 5</b> — para no apagar un anuncio
            que recién arranca. &quot;Días encendido&quot; e &quot;Inversión&quot; son acumulados.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label>Acción</Label>
            <Select value={actionType} onChange={(e) => setActionType(e.target.value as RuleActionType)}>
              <option value="pause">Pausar</option>
              <option value="scale">Escalar presupuesto</option>
              <option value="notify">Notificar</option>
            </Select>
          </div>
          {actionType === "scale" ? (
            <div>
              <Label>Aumento (%)</Label>
              <Input type="number" inputMode="numeric" value={budgetPct} onChange={(e) => setBudgetPct(Number(e.target.value))} />
            </div>
          ) : (
            <div>
              <Label>Frecuencia</Label>
              <Select value={schedule} onChange={(e) => setSchedule(e.target.value as typeof schedule)}>
                <option value="hourly">Cada hora</option>
                <option value="every_3h">Cada 3 horas</option>
                <option value="daily">Diaria</option>
              </Select>
            </div>
          )}
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}

        <div className="sticky bottom-0 -mx-5 flex gap-2 border-t bg-surface px-5 py-3 sm:static sm:mx-0 sm:border-0 sm:px-0 sm:py-0">
          <Button className="flex-1" onClick={submit}>
            Guardar regla
          </Button>
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
