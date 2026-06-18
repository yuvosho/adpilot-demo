"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { Card, CardContent, CardHeader, CardTitle, Button, Select, Input, Label, Badge } from "@/components/ui";
import { CalendarClock, Plus, Play, X } from "lucide-react";
import { format } from "date-fns";

export function ScheduledPanel() {
  const scheduled = useStore((s) => s.scheduled);
  const ads = useStore((s) => s.ads);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const addScheduled = useStore((s) => s.addScheduled);
  const runScheduled = useStore((s) => s.runScheduled);
  const cancelScheduled = useStore((s) => s.cancelScheduled);

  const accountAds = ads.filter((a) => a.adAccountId === activeAccountId);
  const [showForm, setShowForm] = useState(false);
  const [adId, setAdId] = useState("");
  const [changeType, setChangeType] = useState<"activate" | "pause" | "set_budget">("pause");
  const [budget, setBudget] = useState(5000);
  const [runAt, setRunAt] = useState("");

  function save() {
    const ad = accountAds.find((a) => a.id === adId) ?? accountAds[0];
    if (!ad) return;
    addScheduled({
      targetType: "ad",
      targetId: ad.id,
      targetName: ad.name,
      changeType,
      budget: changeType === "set_budget" ? budget : undefined,
      runAt, // si queda vacío, el store usa "mañana" por defecto
    });
    setShowForm(false);
  }

  const label = { activate: "Activar", pause: "Pausar", set_budget: "Ajustar presupuesto" };

  return (
    <Card className="h-fit">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-muted" /> Cambios programados
        </CardTitle>
        <Button size="sm" variant="ghost" onClick={() => setShowForm((v) => !v)}>
          <Plus className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {showForm && (
          <div className="space-y-2 rounded-lg border p-3">
            <div>
              <Label>Anuncio</Label>
              <Select value={adId} onChange={(e) => setAdId(e.target.value)}>
                {accountAds.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Cambio</Label>
              <Select value={changeType} onChange={(e) => setChangeType(e.target.value as typeof changeType)}>
                <option value="pause">Pausar</option>
                <option value="activate">Activar</option>
                <option value="set_budget">Ajustar presupuesto</option>
              </Select>
            </div>
            {changeType === "set_budget" && (
              <div>
                <Label>Nuevo presupuesto/día</Label>
                <Input type="number" inputMode="numeric" value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
              </div>
            )}
            <div>
              <Label>Ejecutar en</Label>
              <Input type="datetime-local" value={runAt} onChange={(e) => setRunAt(e.target.value)} />
            </div>
            <Button size="sm" className="w-full" onClick={save}>
              Programar
            </Button>
          </div>
        )}

        {scheduled.length === 0 && (
          <p className="py-4 text-center text-sm text-muted">No hay cambios programados.</p>
        )}
        {scheduled.map((c) => (
          <div key={c.id} className="rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between">
              <p className="font-medium">{label[c.changeType]}</p>
              <Badge tone={c.status === "pending" ? "info" : c.status === "done" ? "success" : "neutral"}>
                {c.status}
              </Badge>
            </div>
            <p className="text-xs text-muted">{c.targetName}</p>
            <p className="text-xs text-muted-soft">
              {(() => {
                try {
                  return format(new Date(c.runAt), "dd/MM/yyyy HH:mm");
                } catch {
                  return c.runAt;
                }
              })()}
            </p>
            {c.status === "pending" && (
              <div className="mt-2 flex gap-2 sm:gap-1">
                <Button size="sm" variant="outline" onClick={() => runScheduled(c.id)}>
                  <Play className="h-3 w-3" /> Ejecutar ya
                </Button>
                <Button size="sm" variant="ghost" onClick={() => cancelScheduled(c.id)}>
                  <X className="h-3 w-3" /> Cancelar
                </Button>
              </div>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
