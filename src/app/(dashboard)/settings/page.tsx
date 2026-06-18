"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { updateAccountGoals, getBrandBrief, updateBrandBrief } from "@/app/actions";
import type { AdAccount, Plan } from "@/lib/types";
import { PageHeader } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle, Button, Badge, Input, Label, Textarea } from "@/components/ui";
import { Check, Target, Loader2, Sparkles } from "lucide-react";
import { format } from "date-fns";

const PLANS: {
  id: Plan;
  name: string;
  price: string;
  features: string[];
}[] = [
  {
    id: "starter",
    name: "Starter",
    price: "Gratis",
    features: ["1 cuenta publicitaria", "Hasta 10 anuncios", "3 reglas de automatización", "Analytics básico"],
  },
  {
    id: "pro",
    name: "Pro",
    price: "USD 49/mes",
    features: ["3 cuentas", "Anuncios ilimitados", "Reglas ilimitadas", "Alertas por email", "Programación de cambios"],
  },
  {
    id: "agency",
    name: "Agency",
    price: "USD 149/mes",
    features: ["Cuentas ilimitadas", "Multi-moneda ARS/USD", "Roles de equipo", "Soporte prioritario", "API access"],
  },
];

export default function SettingsPage() {
  const subscription = useStore((s) => s.subscription);
  const setPlan = useStore((s) => s.setPlan);
  const accounts = useStore((s) => s.accounts);

  return (
    <div>
      <PageHeader
        title="Plan y ajustes"
        subtitle="Gestioná tu suscripción. Las features avanzadas se desbloquean según el plan."
      />

      <Card className="mb-6">
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-muted">Plan actual</p>
            <p className="text-lg font-bold capitalize">
              {subscription.plan}{" "}
              <Badge tone="success" className="ml-1 align-middle">
                {subscription.status}
              </Badge>
            </p>
          </div>
          <div className="text-sm text-muted">
            {subscription.currentPeriodEnd && (
              <>Renueva el {format(new Date(subscription.currentPeriodEnd), "dd/MM/yyyy")}</>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {PLANS.map((plan) => {
          const current = plan.id === subscription.plan;
          return (
            <Card key={plan.id} className={current ? "border-primary ring-2 ring-primary/20" : ""}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{plan.name}</CardTitle>
                  {current && <Badge tone="primary">Actual</Badge>}
                </div>
                <p className="mt-2 text-2xl font-bold">{plan.price}</p>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-5 w-full"
                  variant={current ? "outline" : "primary"}
                  disabled={current}
                  onClick={() => setPlan(plan.id)}
                >
                  {current ? "Plan activo" : `Cambiar a ${plan.name}`}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Objetivos del negocio por cuenta (M1 del blueprint) */}
      <div className="mt-6">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-bold tracking-tight">
          <Target className="h-5 w-5 text-primary" /> Objetivos del negocio
        </h2>
        <p className="mb-4 text-sm text-muted">
          Definí tus objetivos por cuenta: alimentan los semáforos del Resumen, el pacing de
          presupuesto y las alertas automáticas (CPA alto, ROAS bajo).
        </p>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {accounts.map((a) => (
            <GoalsCard key={a.id} account={a} />
          ))}
        </div>
      </div>

      {/* Brief de marca: contexto que usa la IA de copywriting */}
      <div className="mt-6">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-bold tracking-tight">
          <Sparkles className="h-5 w-5 text-primary" /> Mi marca (para la IA)
        </h2>
        <p className="mb-4 text-sm text-muted">
          Esto es lo que la IA tiene en cuenta cada vez que escribe un anuncio: qué vendés, a
          quién, con qué tono y qué evitar. Cuanto más afilado, mejores y más tuyos salen los
          textos.
        </p>
        <BrandBriefCard />
      </div>
    </div>
  );
}

// ---- Brief de marca ----
function BrandBriefCard() {
  const [brief, setBrief] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getBrandBrief()
      .then((b) => setBrief(b))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    setSaved(false);
    const res = await updateBrandBrief(brief).catch(() => ({ ok: false as const, error: "Error de conexión" }));
    setSaving(false);
    if (!res.ok) {
      alert(res.error ?? "No se pudo guardar");
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando tu brief…
          </div>
        ) : (
          <>
            <Textarea
              rows={10}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="Qué vende tu marca, público, diferenciales, tono, y qué evitar…"
            />
            <Button onClick={save} disabled={saving} className="w-full sm:w-auto">
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Guardando…
                </>
              ) : saved ? (
                <>
                  <Check className="h-4 w-4" /> Guardado
                </>
              ) : (
                "Guardar brief de marca"
              )}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ---- Objetivos por cuenta ----
function GoalsCard({ account }: { account: AdAccount }) {
  const refresh = useStore((s) => s.refresh);
  const [monthlyBudget, setMonthlyBudget] = useState(account.monthlyBudget?.toString() ?? "");
  const [targetCpa, setTargetCpa] = useState(account.targetCpa?.toString() ?? "");
  const [targetRoas, setTargetRoas] = useState(account.targetRoas?.toString() ?? "");
  const [marginPct, setMarginPct] = useState(account.marginPct?.toString() ?? "");
  const [aov, setAov] = useState(account.aov?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const toNum = (s: string) => {
    const n = Number(s.replace(",", "."));
    return s.trim() === "" || !Number.isFinite(n) || n <= 0 ? null : n;
  };

  // Regla de oro 9 del blueprint: el ROAS objetivo se deriva del margen.
  const margin = toNum(marginPct);
  const suggestedRoas = margin ? Number((100 / margin).toFixed(2)) : null;

  async function save() {
    setSaving(true);
    setSaved(false);
    const res = await updateAccountGoals(account.id, {
      monthlyBudget: toNum(monthlyBudget),
      targetCpa: toNum(targetCpa),
      targetRoas: toNum(targetRoas),
      marginPct: margin,
      aov: toNum(aov),
    }).catch(() => ({ ok: false as const, error: "Error de conexión" }));
    setSaving(false);
    if (!res.ok) {
      alert(res.error ?? "No se pudo guardar");
      return;
    }
    setSaved(true);
    refresh().catch(() => {});
    setTimeout(() => setSaved(false), 3000);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm">{account.name}</CardTitle>
        <Badge tone="neutral">{account.currency}</Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label>Presupuesto mensual ({account.currency})</Label>
            <Input inputMode="decimal" value={monthlyBudget} onChange={(e) => setMonthlyBudget(e.target.value)} placeholder="ej: 1500000" />
          </div>
          <div>
            <Label>CPA objetivo</Label>
            <Input inputMode="decimal" value={targetCpa} onChange={(e) => setTargetCpa(e.target.value)} placeholder="ej: 8000" />
          </div>
          <div>
            <Label>ROAS objetivo</Label>
            <Input inputMode="decimal" value={targetRoas} onChange={(e) => setTargetRoas(e.target.value)} placeholder="ej: 3" />
          </div>
          <div>
            <Label>Margen (%)</Label>
            <Input inputMode="decimal" value={marginPct} onChange={(e) => setMarginPct(e.target.value)} placeholder="ej: 45" />
          </div>
          <div>
            <Label>Ticket promedio (AOV)</Label>
            <Input inputMode="decimal" value={aov} onChange={(e) => setAov(e.target.value)} placeholder="ej: 25000" />
          </div>
        </div>
        {suggestedRoas && (
          <p className="text-xs text-muted">
            💡 Con margen {margin}%, el ROAS de equilibrio es <b>{suggestedRoas}x</b> — tu objetivo
            debería estar por encima de eso.
          </p>
        )}
        <Button onClick={save} disabled={saving} className="w-full">
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Guardando…
            </>
          ) : saved ? (
            <>
              <Check className="h-4 w-4" /> Guardado
            </>
          ) : (
            "Guardar objetivos"
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
