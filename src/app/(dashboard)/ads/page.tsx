"use client";

import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { getAdPreview } from "@/app/actions";
import { formatCurrency, formatNumber, formatPct } from "@/lib/utils";
import { PageHeader } from "@/components/shared";
import { Button, Badge, Input } from "@/components/ui";
import type { Ad } from "@/lib/types";
import { Pause, Play, TrendingUp, Download, Search, Film, Loader2, X, Pencil, Trash2, Copy, MoreVertical, SlidersHorizontal, Eye } from "lucide-react";
import { periodLabel } from "@/lib/periods";

export default function AdsPage() {
  const ads = useStore((s) => s.ads);
  const accounts = useStore((s) => s.accounts);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const setStatus = useStore((s) => s.setAdStatus);
  const setBudget = useStore((s) => s.setAdBudget);
  const renameAdInStore = useStore((s) => s.renameAd);
  const deleteAdInStore = useStore((s) => s.deleteAd);
  const duplicateAdInStore = useStore((s) => s.duplicateAd);
  const [filter, setFilter] = useState<"all" | "active" | "paused" | "archived">("all");
  const [query, setQuery] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState<"all" | "7" | "30" | "90" | "365">("all");
  // Cutoff calculado en el handler (Date.now() está prohibido durante el render).
  const [dateCutoff, setDateCutoff] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<"spend" | "roas" | "cpa" | "purchases" | "recent" | "name">("spend");
  const [preview, setPreview] = useState<Ad | null>(null);
  const [menuAd, setMenuAd] = useState<Ad | null>(null); // bottom-sheet de acciones (mobile)
  const [showFilters, setShowFilters] = useState(false); // filtros colapsables (mobile)
  const [busyId, setBusyId] = useState<string | null>(null); // anuncio con una acción en vuelo
  const period = useStore((s) => s.period);
  const activeFilterCount = (campaignFilter !== "all" ? 1 : 0) + (dateFilter !== "all" ? 1 : 0);

  const account = accounts.find((a) => a.id === activeAccountId)!;

  // Campañas presentes (para el filtro por campaña).
  const campaignOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of ads) {
      if (a.adAccountId === activeAccountId && a.campaignName) map.set(a.campaignId, a.campaignName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name));
  }, [ads, activeAccountId]);

  const accountAds = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = ads
      .filter((a) => a.adAccountId === activeAccountId)
      .filter((a) => (filter === "all" ? true : a.status === filter))
      .filter((a) => (campaignFilter === "all" ? true : a.campaignId === campaignFilter))
      .filter((a) => (dateCutoff === null ? true : new Date(a.createdAt).getTime() >= dateCutoff))
      .filter(
        (a) =>
          !q ||
          a.name.toLowerCase().includes(q) ||
          a.campaignName.toLowerCase().includes(q) ||
          a.adsetName.toLowerCase().includes(q),
      );
    switch (sortBy) {
      case "roas":
        return list.sort((a, b) => b.metrics.roas - a.metrics.roas);
      case "cpa":
        // CPA: menor es mejor; sin compras al final.
        return list.sort((a, b) => (a.metrics.cpa || Infinity) - (b.metrics.cpa || Infinity));
      case "purchases":
        return list.sort((a, b) => b.metrics.purchases - a.metrics.purchases);
      case "recent":
        return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      case "name":
        return list.sort((a, b) => a.name.localeCompare(b.name));
      default:
        return list.sort((a, b) => b.metrics.spend - a.metrics.spend);
    }
  }, [ads, activeAccountId, filter, query, campaignFilter, dateCutoff, sortBy]);

  const SORT_LABELS: Record<typeof sortBy, string> = {
    spend: "inversión",
    roas: "ROAS",
    cpa: "CPA",
    purchases: "compras",
    recent: "más recientes",
    name: "nombre",
  };

  function exportCsv() {
    const header = ["Anuncio", "Campaña", "Adset", "Estado", "Presupuesto/día", "Spend", "Impresiones", "Clicks", "CTR %", "CPA", "ROAS", "Compras"];
    const rows = accountAds.map((a) => [
      a.name, a.campaignName, a.adsetName, a.status, a.dailyBudget,
      a.metrics.spend, a.metrics.impressions, a.metrics.clicks,
      a.metrics.ctr, a.metrics.cpa, a.metrics.roas, a.metrics.purchases,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `adpilot-anuncios-${account.currency.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Estas acciones tocan tu cuenta REAL de Meta.
  async function pause(id: string, name: string) {
    if (!confirm(`¿Pausar el anuncio "${name}" en Meta? Esta acción detiene la entrega real.`)) return;
    setBusyId(id);
    try {
      await setStatus(id, "paused");
    } catch (e) {
      alert(`No se pudo pausar en Meta: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setBusyId(null);
    }
  }
  async function activate(id: string, name: string) {
    if (!confirm(`¿Activar el anuncio "${name}" en Meta? Va a empezar a entregar (y gastar).`)) return;
    setBusyId(id);
    try {
      await setStatus(id, "active");
    } catch (e) {
      alert(`No se pudo activar en Meta: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setBusyId(null);
    }
  }
  async function scale(id: string, current: number) {
    const next = Math.round(current * 1.2);
    if (!confirm(`¿Escalar presupuesto del adset de ${formatCurrency(current, account.currency)} a ${formatCurrency(next, account.currency)} (+20%) en Meta?`)) return;
    setBusyId(id);
    try {
      await setBudget(id, next);
    } catch (e) {
      alert(`No se pudo cambiar el presupuesto: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setBusyId(null);
    }
  }
  async function rename(id: string, currentName: string) {
    const name = prompt("Nuevo nombre del anuncio (se cambia también en Meta):", currentName);
    if (name === null) return; // canceló
    if (name.trim() === currentName || name.trim().length < 2) return;
    setBusyId(id);
    try {
      await renameAdInStore(id, name);
    } catch (e) {
      alert(`No se pudo renombrar: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setBusyId(null);
    }
  }
  async function removeAd(id: string, name: string) {
    if (!confirm(`¿ELIMINAR el anuncio "${name}" de Meta?\n\nEsta acción es irreversible (se pierde también su historial de métricas en Meta).`)) return;
    setBusyId(id);
    try {
      await deleteAdInStore(id);
    } catch (e) {
      alert(`No se pudo eliminar: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setBusyId(null);
    }
  }

  const filters: { key: typeof filter; label: string }[] = [
    { key: "all", label: "Todos" },
    { key: "active", label: "Activos" },
    { key: "paused", label: "Pausados" },
    { key: "archived", label: "Archivados" },
  ];

  async function duplicate(id: string, name: string, currentCopy: string) {
    if (
      !confirm(
        `¿Duplicar "${name}"?\n\nSe crea un anuncio NUEVO (pausado) con el mismo video. Es la única forma de volver a usar un anuncio archivado.`,
      )
    )
      return;
    const message = prompt(
      "Texto del anuncio (el copy que se va a mostrar):",
      currentCopy || "",
    );
    if (message === null) return; // canceló
    setBusyId(id);
    try {
      const movedTo = await duplicateAdInStore(id, message);
      if (movedTo) {
        alert(
          `Listo: el conjunto original estaba archivado, así que la copia se creó (pausada) en "${movedTo}".`,
        );
      }
    } catch (e) {
      alert(`No se pudo duplicar: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Biblioteca de anuncios"
        subtitle={`${account.name} · métricas de: ${periodLabel(period).toLowerCase()} · ordenados por ${SORT_LABELS[sortBy]}`}
        actions={
          <span className="brand-gradient inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold text-white shadow-soft">
            {accountAds.length} anuncios
          </span>
        }
      />

      {/* Barra de filtros: búsqueda + estado siempre visibles; el resto colapsa en mobile */}
      <div className="mb-5 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              className="h-11 w-full pl-8 sm:h-9 sm:w-44"
              placeholder="Buscar por nombre…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="flex w-full gap-1 rounded-lg border bg-surface p-1 sm:w-auto">
            {filters.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`flex-1 rounded-md px-3 py-2 text-sm font-medium sm:flex-initial sm:py-1 ${
                  filter === f.key ? "bg-primary text-primary-fg" : "text-muted hover:bg-slate-100"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Toggle de filtros avanzados (solo mobile) */}
          <button
            onClick={() => setShowFilters((v) => !v)}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border bg-surface text-sm font-medium sm:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" /> Filtros
            {activeFilterCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <div className={`${showFilters ? "flex" : "hidden"} flex-wrap items-center gap-2 sm:flex`}>
          <select
            value={campaignFilter}
            onChange={(e) => setCampaignFilter(e.target.value)}
            className="h-11 w-full cursor-pointer rounded-lg border bg-surface px-2.5 text-sm font-medium outline-none focus:border-primary sm:h-9 sm:w-auto sm:max-w-52"
            title="Filtrar por campaña"
          >
            <option value="all">Todas las campañas</option>
            {campaignOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={dateFilter}
            onChange={(e) => {
              const v = e.target.value as typeof dateFilter;
              setDateFilter(v);
              setDateCutoff(v === "all" ? null : Date.now() - Number(v) * 86_400_000);
            }}
            className="h-11 w-full cursor-pointer rounded-lg border bg-surface px-2.5 text-sm font-medium outline-none focus:border-primary sm:h-9 sm:w-auto"
            title="Filtrar por fecha de publicación"
          >
            <option value="all">Publicados: siempre</option>
            <option value="7">Últimos 7 días</option>
            <option value="30">Últimos 30 días</option>
            <option value="90">Últimos 90 días</option>
            <option value="365">Último año</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-11 w-full cursor-pointer rounded-lg border bg-surface px-2.5 text-sm font-medium outline-none focus:border-primary sm:h-9 sm:w-auto"
            title="Ordenar por"
          >
            <option value="spend">Ordenar: inversión</option>
            <option value="roas">Ordenar: ROAS</option>
            <option value="cpa">Ordenar: CPA (menor)</option>
            <option value="purchases">Ordenar: compras</option>
            <option value="recent">Ordenar: más recientes</option>
            <option value="name">Ordenar: nombre A-Z</option>
          </select>

          <Button size="sm" variant="outline" onClick={exportCsv} title="Exportar CSV" className="w-full sm:w-auto">
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
        </div>
      </div>

      {accountAds.length === 0 ? (
        <div className="rounded-2xl border bg-surface py-16 text-center text-sm text-muted shadow-soft">
          No hay anuncios con este filtro. Tocá ↻ arriba para sincronizar desde Meta.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {accountAds.map((ad) => (
            <AdCard
              key={ad.id}
              ad={ad}
              currency={account.currency}
              busy={busyId === ad.id}
              onPreview={() => setPreview(ad)}
              onMenu={() => setMenuAd(ad)}
              onPause={() => pause(ad.id, ad.name)}
              onActivate={() => activate(ad.id, ad.name)}
              onScale={() => scale(ad.id, ad.dailyBudget)}
              onRename={() => rename(ad.id, ad.name)}
              onDelete={() => removeAd(ad.id, ad.name)}
              onDuplicate={() => duplicate(ad.id, ad.name, ad.copy)}
            />
          ))}
        </div>
      )}

      {preview && <PreviewModal ad={preview} onClose={() => setPreview(null)} />}
      {menuAd && (
        <AdActionSheet
          ad={menuAd}
          onClose={() => setMenuAd(null)}
          onPreview={() => setPreview(menuAd)}
          onPause={() => pause(menuAd.id, menuAd.name)}
          onActivate={() => activate(menuAd.id, menuAd.name)}
          onScale={() => scale(menuAd.id, menuAd.dailyBudget)}
          onRename={() => rename(menuAd.id, menuAd.name)}
          onDelete={() => removeAd(menuAd.id, menuAd.name)}
          onDuplicate={() => duplicate(menuAd.id, menuAd.name, menuAd.copy)}
        />
      )}
    </div>
  );
}

// Bottom-sheet de acciones para mobile: se renderiza a nivel de página (fuera de la card,
// que tiene overflow-hidden) y por eso nunca se corta. En desktop las acciones siguen en
// el hover de la card, así que esta hoja es sm:hidden.
function AdActionSheet({
  ad,
  onClose,
  onPreview,
  onPause,
  onActivate,
  onScale,
  onRename,
  onDelete,
  onDuplicate,
}: {
  ad: Ad;
  onClose: () => void;
  onPreview: () => void;
  onPause: () => void;
  onActivate: () => void;
  onScale: () => void;
  onRename: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const isActive = ad.status === "active";
  const isArchived = ad.status === "archived";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const itemClass =
    "flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-slate-100";

  return (
    <div className="fixed inset-0 z-50 sm:hidden" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" aria-hidden="true" />
      <div
        className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl bg-surface p-2 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-slate-300" />
        <div className="px-3 py-2">
          <p className="truncate text-sm font-semibold">{ad.name}</p>
          <p className="truncate text-xs text-muted">{ad.campaignName}</p>
        </div>
        <div className="space-y-0.5">
          <button className={itemClass} onClick={run(onPreview)}>
            <Eye className="h-4 w-4 text-muted" /> Ver anuncio
          </button>
          {!isArchived &&
            (isActive ? (
              <button className={itemClass} onClick={run(onPause)}>
                <Pause className="h-4 w-4 text-muted" /> Pausar
              </button>
            ) : (
              <button className={itemClass} onClick={run(onActivate)}>
                <Play className="h-4 w-4 text-muted" /> Activar
              </button>
            ))}
          {!isArchived && (
            <button className={itemClass} onClick={run(onScale)}>
              <TrendingUp className="h-4 w-4 text-muted" /> Escalar presupuesto +20%
            </button>
          )}
          <button className={itemClass} onClick={run(onDuplicate)}>
            <Copy className="h-4 w-4 text-muted" /> Duplicar
          </button>
          <button className={itemClass} onClick={run(onRename)}>
            <Pencil className="h-4 w-4 text-muted" /> Renombrar
          </button>
          <div className="my-1 border-t" />
          <button className={`${itemClass} text-danger hover:bg-danger-soft`} onClick={run(onDelete)}>
            <Trash2 className="h-4 w-4" /> Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}

// Modal de preview: reproduce el VIDEO real del anuncio (mp4 del CDN de Meta).
// Si el anuncio no tiene video, cae al preview oficial de Meta (iframe).
function PreviewModal({ ad, onClose }: { ad: Ad; onClose: () => void }) {
  const hasVideo = !!ad.videoUrl;
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (hasVideo) return; // con video propio no hace falta el iframe
    let alive = true;
    getAdPreview(ad.id)
      .then((h) => {
        if (!alive) return;
        if (h) setHtml(h);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [ad.id, hasVideo]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{ad.name}</p>
            <p className="truncate text-xs text-muted">{ad.campaignName}</p>
          </div>
          <button
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 sm:h-8 sm:w-8"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black">
          {hasVideo ? (
            <video
              src={ad.videoUrl!}
              poster={ad.thumbnailUrl ?? undefined}
              controls
              autoPlay
              playsInline
              className="max-h-[60vh] w-full object-contain"
            />
          ) : failed ? (
            <p className="py-16 text-sm text-slate-300">No se pudo cargar el preview de Meta.</p>
          ) : html ? (
            <div
              className="bg-slate-50 p-3 [&_iframe]:mx-auto [&_iframe]:max-w-full"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <div className="flex items-center gap-2 py-16 text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando preview…
            </div>
          )}
        </div>

        {ad.copy && (
          <div className="max-h-28 overflow-auto border-t px-4 py-3">
            <p className="whitespace-pre-line text-xs leading-snug text-muted">{ad.copy}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function AdCard({
  ad,
  currency,
  busy,
  onPreview,
  onMenu,
  onPause,
  onActivate,
  onScale,
  onRename,
  onDelete,
  onDuplicate,
}: {
  ad: Ad;
  currency: "ARS" | "USD";
  busy: boolean;
  onPreview: () => void;
  onMenu: () => void;
  onPause: () => void;
  onActivate: () => void;
  onScale: () => void;
  onRename: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const m = ad.metrics;
  const isActive = ad.status === "active";
  const isArchived = ad.status === "archived";

  // Estado visible: combina el estado del anuncio con la fase de aprendizaje real del adset.
  const state = (() => {
    if (isArchived) return { tone: "neutral" as const, label: "Archivado" };
    if (ad.status === "pending") return { tone: "info" as const, label: "Pendiente" };
    if (ad.status === "error") return { tone: "danger" as const, label: "Con problemas" };
    if (!isActive) return { tone: "warning" as const, label: "Pausado" };
    if (ad.learningStatus === "LEARNING") return { tone: "info" as const, label: "Aprendiendo" };
    if (ad.learningStatus === "FAIL") return { tone: "warning" as const, label: "Apr. limitado" };
    if (m.spend === 0) return { tone: "info" as const, label: "Aprendiendo" };
    return { tone: "success" as const, label: "Activo" };
  })();

  return (
    <div className="group relative overflow-hidden rounded-2xl border bg-surface shadow-soft transition hover:-translate-y-0.5">
      {/* Kebab de acciones (mobile): hermano del media (no hijo), así su clic nunca abre el preview.
          Abre el bottom-sheet a nivel de página. */}
      <button
        onClick={onMenu}
        aria-label="Acciones del anuncio"
        className="absolute right-2 top-2 z-20 flex h-9 w-9 items-center justify-center rounded-lg bg-black/55 text-white backdrop-blur hover:bg-black/75 sm:hidden"
      >
        <MoreVertical className="h-5 w-5" />
      </button>

      {/* Overlay de carga mientras una acción real toca Meta */}
      {busy && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
          <Loader2 className="h-6 w-6 animate-spin text-white" />
        </div>
      )}

      {/* Media: clic abre el preview real (video) del anuncio */}
      <div
        className="relative aspect-[4/5] w-full cursor-pointer overflow-hidden bg-slate-900"
        onClick={onPreview}
        title="Ver preview del anuncio"
      >
        {ad.videoUrl ? (
          <video
            src={ad.videoUrl}
            poster={ad.thumbnailUrl ?? undefined}
            muted
            loop
            playsInline
            preload="none"
            className="h-full w-full object-cover"
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => {
              e.currentTarget.pause();
              e.currentTarget.currentTime = 0;
            }}
          />
        ) : ad.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ad.thumbnailUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Film className="h-8 w-8 text-slate-600" />
          </div>
        )}

        {/* Play hint */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur">
            <Play className="h-5 w-5" />
          </div>
        </div>

        {/* Estado */}
        <div className="absolute left-2 top-2">
          <Badge tone={state.tone}>{state.label}</Badge>
        </div>

        {/* Acciones en desktop: aparecen al hover. En mobile se usa el kebab + bottom-sheet. */}
        <div className="absolute inset-x-2 bottom-2 hidden justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 sm:flex">
          {/* Archivados: Meta solo permite renombrar o duplicar. */}
          {!isArchived &&
            (isActive ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onPause();
                }}
                title="Pausar en Meta"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur hover:bg-black/80"
              >
                <Pause className="h-4 w-4" />
              </button>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onActivate();
                }}
                title="Activar en Meta"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur hover:bg-black/80"
              >
                <Play className="h-4 w-4" />
              </button>
            ))}
          {!isArchived && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onScale();
              }}
              title="Escalar presupuesto +20%"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur hover:bg-black/80"
            >
              <TrendingUp className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate();
            }}
            title={isArchived ? "Duplicar (única forma de reusar un archivado)" : "Duplicar anuncio"}
            className={`flex h-8 w-8 items-center justify-center rounded-lg text-white backdrop-blur ${
              isArchived ? "bg-primary/90 hover:bg-primary" : "bg-black/60 hover:bg-black/80"
            }`}
          >
            <Copy className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRename();
            }}
            title="Renombrar anuncio"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur hover:bg-black/80"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title="Eliminar anuncio (irreversible)"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-danger/80 text-white backdrop-blur hover:bg-danger"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Info + métricas */}
      <div className="p-3">
        <p className="truncate text-sm font-semibold" title={ad.name}>
          {ad.name}
        </p>
        <p className="truncate text-[11px] text-muted" title={ad.campaignName}>
          {ad.campaignName}
          {ad.createdAt && (
            <span className="text-muted-soft">
              {" · "}
              {new Date(ad.createdAt).toLocaleDateString("es-AR", {
                day: "2-digit",
                month: "2-digit",
                year: "2-digit",
              })}
            </span>
          )}
        </p>

        <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-2.5">
          <Metric label="Gasto" value={formatCurrency(m.spend, currency)} />
          <Metric
            label="ROAS"
            value={m.roas > 0 ? `${m.roas.toFixed(2)}x` : "—"}
            tone={m.roas >= 2 ? "good" : m.roas > 0 ? "bad" : undefined}
          />
          <Metric label="CPA" value={m.cpa > 0 ? formatCurrency(m.cpa, currency) : "—"} />
          <Metric label="Compras" value={formatNumber(m.purchases)} />
          <Metric label="CTR" value={m.ctr > 0 ? formatPct(m.ctr) : "—"} />
          <Metric label="Presup./día" value={ad.dailyBudget > 0 ? formatCurrency(ad.dailyBudget, currency) : "—"} />
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-soft">{label}</p>
      <p
        className={`truncate text-sm font-bold tabular-nums ${
          tone === "good" ? "text-success" : tone === "bad" ? "text-danger" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
