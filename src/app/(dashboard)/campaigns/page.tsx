"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import {
  getCampaignTree,
  setCampaignStatus,
  renameCampaign,
  setCampaignBudget,
  deleteCampaignAction,
  setAdSetStatusAction,
  renameAdSet,
  setAdSetBudgetAction,
  deleteAdSetAction,
  type CampaignNode,
  type MutationResult,
} from "@/app/actions";
import { formatCurrency } from "@/lib/utils";
import { PageHeader } from "@/components/shared";
import { Card, CardContent, Badge, Button, Input } from "@/components/ui";
import {
  Megaphone,
  Layers,
  Pause,
  Play,
  Pencil,
  Trash2,
  CircleDollarSign,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";

const OBJECTIVE_LABELS: Record<string, string> = {
  OUTCOME_SALES: "Ventas",
  OUTCOME_TRAFFIC: "Tráfico",
  OUTCOME_LEADS: "Leads",
  OUTCOME_AWARENESS: "Reconocimiento",
  OUTCOME_ENGAGEMENT: "Interacción",
  OUTCOME_APP_PROMOTION: "App",
};

export default function CampaignsPage() {
  const accounts = useStore((s) => s.accounts);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const refreshStore = useStore((s) => s.refresh);
  const account = accounts.find((a) => a.id === activeAccountId);
  const currency = account?.currency ?? "ARS";

  // Guardamos el árbol junto con la cuenta a la que pertenece: si el usuario
  // cambia de cuenta, `tree` deriva a null (estado de carga) sin setState síncrono.
  const [loaded, setLoaded] = useState<{ accountId: string; tree: CampaignNode[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    const acc = activeAccountId;
    if (!acc) return Promise.resolve();
    return getCampaignTree(acc)
      .catch(() => [] as CampaignNode[])
      .then((t) => setLoaded({ accountId: acc, tree: t }));
  }, [activeAccountId]);

  useEffect(() => {
    load();
  }, [load]);

  const tree = loaded && loaded.accountId === activeAccountId ? loaded.tree : null;

  // Filtros
  const [cQuery, setCQuery] = useState("");
  const [cStatus, setCStatus] = useState<"all" | "ACTIVE" | "PAUSED">("all");
  const [cSort, setCSort] = useState<"recent" | "name" | "budget">("recent");

  const filteredTree = useMemo(() => {
    if (!tree) return null;
    const q = cQuery.trim().toLowerCase();
    const list = tree
      .filter((c) => (cStatus === "all" ? true : c.status === cStatus))
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.adsets.some((a) => a.name.toLowerCase().includes(q)),
      );
    switch (cSort) {
      case "name":
        return [...list].sort((a, b) => a.name.localeCompare(b.name));
      case "budget":
        return [...list].sort(
          (a, b) =>
            (b.dailyBudget ?? Math.max(0, ...b.adsets.map((x) => x.dailyBudget ?? 0))) -
            (a.dailyBudget ?? Math.max(0, ...a.adsets.map((x) => x.dailyBudget ?? 0))),
        );
      default:
        return [...list].sort(
          (a, b) =>
            new Date(b.createdTime ?? 0).getTime() - new Date(a.createdTime ?? 0).getTime(),
        );
    }
  }, [tree, cQuery, cStatus, cSort]);

  // Ejecuta una mutación real, muestra el error de Meta si falla, y recarga.
  async function run(id: string, fn: () => Promise<MutationResult>) {
    setBusy(id);
    try {
      const res = await fn().catch(() => ({ ok: false, error: "Error de conexión" }));
      if (!res.ok) {
        alert(res.error ?? "Meta rechazó el cambio");
      } else {
        await load();
        refreshStore().catch(() => {}); // los nombres también viven en los anuncios
      }
    } finally {
      setBusy(null);
    }
  }

  function askBudget(label: string, current: number | null): number | null {
    const raw = prompt(
      `${label}\nPresupuesto diario en ${currency} (solo números):`,
      current ? String(Math.round(current)) : "",
    );
    if (raw === null) return null;
    const value = Number(raw.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(value) || value <= 0) {
      alert("Poné un número válido mayor a 0.");
      return null;
    }
    return value;
  }

  return (
    <div>
      <PageHeader
        title="Campañas"
        subtitle={`${account?.name ?? ""} · administrá campañas, conjuntos y presupuestos (cambios reales en Meta)`}
        actions={
          <Button variant="outline" onClick={load} disabled={tree === null}>
            <RefreshCw className={`h-4 w-4 ${tree === null ? "animate-spin" : ""}`} /> Recargar
          </Button>
        }
      />

      {/* Barra de filtros */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            className="h-11 w-full pl-8 sm:h-9 sm:w-52"
            placeholder="Buscar campaña o adset…"
            value={cQuery}
            onChange={(e) => setCQuery(e.target.value)}
          />
        </div>
        <div className="flex w-full gap-1 rounded-lg border bg-surface p-1 sm:w-auto">
          {(
            [
              { key: "all", label: "Todas" },
              { key: "ACTIVE", label: "Activas" },
              { key: "PAUSED", label: "Pausadas" },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              onClick={() => setCStatus(f.key)}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium sm:flex-initial sm:py-1 ${
                cStatus === f.key ? "bg-primary text-primary-fg" : "text-muted hover:bg-slate-100"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <select
          value={cSort}
          onChange={(e) => setCSort(e.target.value as typeof cSort)}
          className="h-11 w-full cursor-pointer rounded-lg border bg-surface px-2.5 text-sm font-medium outline-none focus:border-primary sm:h-9 sm:w-auto"
          title="Ordenar por"
        >
          <option value="recent">Ordenar: más recientes</option>
          <option value="name">Ordenar: nombre A-Z</option>
          <option value="budget">Ordenar: presupuesto</option>
        </select>
      </div>

      {tree === null ? (
        <div className="flex items-center justify-center gap-2 py-24 text-muted">
          <Loader2 className="h-5 w-5 animate-spin" /> Leyendo tus campañas de Meta…
        </div>
      ) : !filteredTree || filteredTree.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center text-sm text-muted">
            {tree.length === 0
              ? "No encontramos campañas en esta cuenta."
              : "Ninguna campaña coincide con los filtros."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredTree.map((c) => {
            const active = c.status === "ACTIVE";
            return (
              <Card key={c.id} className={busy === c.id ? "opacity-60" : ""}>
                <CardContent className="p-4">
                  {/* Campaña */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="brand-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-soft">
                        <Megaphone className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-semibold">{c.name}</p>
                          <Badge tone={active ? "success" : "warning"}>
                            {active ? "Activa" : "Pausada"}
                          </Badge>
                          {c.objective && (
                            <Badge tone="neutral">{OBJECTIVE_LABELS[c.objective] ?? c.objective}</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted">
                          {c.dailyBudget
                            ? `Presupuesto de campaña (CBO): ${formatCurrency(c.dailyBudget, currency)}/día`
                            : c.lifetimeBudget
                              ? `Presupuesto total: ${formatCurrency(c.lifetimeBudget, currency)}`
                              : "Presupuesto por conjunto (ABO)"}
                          {" · "}
                          {c.adsets.length} conjunto(s)
                          {c.createdTime && (
                            <>
                              {" · creada el "}
                              {new Date(c.createdTime).toLocaleDateString("es-AR", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                              })}
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {active ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (confirm(`¿Pausar la campaña "${c.name}"? Detiene TODOS sus anuncios.`))
                              run(c.id, () => setCampaignStatus(c.id, "PAUSED"));
                          }}
                        >
                          <Pause className="h-3.5 w-3.5" /> Pausar
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (confirm(`¿Activar la campaña "${c.name}"? Sus anuncios activos van a entregar (y gastar).`))
                              run(c.id, () => setCampaignStatus(c.id, "ACTIVE"));
                          }}
                        >
                          <Play className="h-3.5 w-3.5" /> Activar
                        </Button>
                      )}
                      {c.dailyBudget !== null && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Editar presupuesto diario (CBO)"
                          onClick={() => {
                            const v = askBudget(`Campaña: ${c.name}`, c.dailyBudget);
                            if (v !== null) run(c.id, () => setCampaignBudget(c.id, v));
                          }}
                        >
                          <CircleDollarSign className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Renombrar campaña"
                        onClick={() => {
                          const name = prompt("Nuevo nombre de la campaña:", c.name);
                          if (name && name.trim() !== c.name) run(c.id, () => renameCampaign(c.id, name));
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Eliminar campaña (irreversible)"
                        onClick={() => {
                          if (
                            confirm(
                              `¿ELIMINAR la campaña "${c.name}" con sus ${c.adsets.length} conjunto(s) y todos sus anuncios?\n\nEsta acción es IRREVERSIBLE en Meta.`,
                            )
                          )
                            run(c.id, () => deleteCampaignAction(c.id));
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-danger" />
                      </Button>
                    </div>
                  </div>

                  {/* Adsets */}
                  {c.adsets.length > 0 && (
                    <div className="mt-3 space-y-1.5 border-t pt-3">
                      {c.adsets.map((a) => {
                        const aActive = a.status === "ACTIVE";
                        return (
                          <div
                            key={a.id}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50/70 px-3 py-2 ${
                              busy === a.id ? "opacity-60" : ""
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <Layers className="h-4 w-4 shrink-0 text-muted-soft" />
                              <p className="truncate text-sm font-medium">{a.name}</p>
                              <Badge tone={aActive ? "success" : "warning"}>
                                {aActive ? "Activo" : "Pausado"}
                              </Badge>
                              {a.destinationType?.includes("PHONE_CALL") && (
                                <Badge tone="info">✆ llamadas</Badge>
                              )}
                              <span className="text-xs text-muted">
                                {a.dailyBudget
                                  ? `${formatCurrency(a.dailyBudget, currency)}/día`
                                  : "presupuesto de campaña"}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5 sm:gap-0.5">
                              {aActive ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Pausar conjunto"
                                  onClick={() => {
                                    if (confirm(`¿Pausar el conjunto "${a.name}"?`))
                                      run(a.id, () => setAdSetStatusAction(a.id, "PAUSED"));
                                  }}
                                >
                                  <Pause className="h-3.5 w-3.5" />
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Activar conjunto"
                                  onClick={() => {
                                    if (confirm(`¿Activar el conjunto "${a.name}"? Puede empezar a gastar.`))
                                      run(a.id, () => setAdSetStatusAction(a.id, "ACTIVE"));
                                  }}
                                >
                                  <Play className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {a.dailyBudget !== null && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Editar presupuesto diario del conjunto"
                                  onClick={() => {
                                    const v = askBudget(`Conjunto: ${a.name}`, a.dailyBudget);
                                    if (v !== null) run(a.id, () => setAdSetBudgetAction(a.id, v));
                                  }}
                                >
                                  <CircleDollarSign className="h-4 w-4" />
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Renombrar conjunto"
                                onClick={() => {
                                  const name = prompt("Nuevo nombre del conjunto:", a.name);
                                  if (name && name.trim() !== a.name) run(a.id, () => renameAdSet(a.id, name));
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Eliminar conjunto (irreversible)"
                                onClick={() => {
                                  if (
                                    confirm(
                                      `¿ELIMINAR el conjunto "${a.name}" y todos sus anuncios?\n\nIrreversible en Meta.`,
                                    )
                                  )
                                    run(a.id, () => deleteAdSetAction(a.id));
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-danger" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
