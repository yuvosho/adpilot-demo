"use client";

import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import {
  browseDrive,
  listRealCampaigns,
  listRealAdSets,
  listRealPages,
  createAdsFromDrive,
  generateCreativeVariants,
  checkInstagramIdentity,
} from "@/app/actions";
import { generateCopyForProduct } from "@/lib/copies";
import type { DriveVideo } from "@/lib/types";
import type { CreativeVariant } from "@/lib/ai-copy";
import { PageHeader } from "@/components/shared";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Select,
  Input,
  Textarea,
  Label,
  Badge,
} from "@/components/ui";
import {
  CheckCircle2,
  Film,
  Folder,
  ChevronRight,
  Loader2,
  Sparkles,
  ShieldCheck,
  XCircle,
  X,
  Wand2,
  AlertTriangle,
  Circle,
  Phone,
  Image as ImageIcon,
} from "lucide-react";

interface Option {
  id: string;
  name: string;
}

interface CampaignOption extends Option {
  objective?: string;
  effective_status?: string;
  status?: string;
}

interface AdSetOption extends Option {
  destination_type?: string;
  effective_status?: string;
  status?: string;
  promoted_object?: { pixel_id?: string; custom_event_type?: string } | null;
}

/** Cartelito de estado: verde si entrega, amarillo si está pausado. */
function statusBadge(item?: { effective_status?: string; status?: string }): {
  label: string;
  tone: "success" | "warning" | "neutral";
} | null {
  if (!item) return null;
  const s = (item.effective_status ?? item.status ?? "").toUpperCase();
  if (!s) return null;
  if (s === "ACTIVE") return { label: "Activa", tone: "success" };
  if (s === "PAUSED") return { label: "Pausada", tone: "warning" };
  if (s === "CAMPAIGN_PAUSED") return { label: "Pausada (campaña)", tone: "warning" };
  if (s === "ADSET_PAUSED") return { label: "Pausada (conjunto)", tone: "warning" };
  return { label: s.toLowerCase().replace(/_/g, " "), tone: "neutral" };
}

/** ¿La campaña optimiza a ventas/conversiones? (necesita píxel en el adset). */
function isSalesObjective(objective?: string): boolean {
  return /SALES|CONVERSION/i.test(objective ?? "");
}

/** Límite duro de Meta para subir un video. */
const MAX_VIDEO_MB = 4000;

/** Adsets con destino "llamadas" necesitan teléfono en el creativo (no soportado). */
function needsPhone(a: AdSetOption): boolean {
  return !!a.destination_type?.includes("PHONE_CALL");
}

type VideoState = "wait" | "uploading" | "done" | "error";

const DRIVE_ROOT: Option = { id: "root", name: "Mi Drive" };

/** Botones (CTA) disponibles, con etiqueta en español. */
const CTA_OPTIONS: { value: string; label: string }[] = [
  { value: "LEARN_MORE", label: "Más información" },
  { value: "SHOP_NOW", label: "Comprar ahora" },
  { value: "BUY_NOW", label: "Comprar ya" },
  { value: "SEE_DETAILS", label: "Ver detalles" },
  { value: "ORDER_NOW", label: "Pedir ahora" },
];

export default function UploadPage() {
  const products = useStore((s) => s.products);
  const activeAccountId = useStore((s) => s.activeAccountId);
  const refresh = useStore((s) => s.refresh);

  // Explorador de Drive: navegación por carpetas (como en el Drive real).
  const [path, setPath] = useState<Option[]>([DRIVE_ROOT]);
  const [folders, setFolders] = useState<Option[]>([]);
  const [videos, setVideos] = useState<DriveVideo[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(true);
  // La selección vive en un Map para que sobreviva al navegar entre carpetas.
  const [selected, setSelected] = useState<Map<string, DriveVideo>>(new Map());
  // Modo de creación: "files" = un anuncio por archivo (videos/fotos);
  // "placement" = UN anuncio con el mismo video en dos tamaños (feed + vertical).
  const [mode, setMode] = useState<"files" | "placement">("files");
  const [feedVideo, setFeedVideo] = useState<DriveVideo | null>(null);
  const [verticalVideo, setVerticalVideo] = useState<DriveVideo | null>(null);
  const [productId, setProductId] = useState("");
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [adsets, setAdsets] = useState<AdSetOption[]>([]);
  const [pages, setPages] = useState<Option[]>([]);
  const [campaignId, setCampaignId] = useState("");
  const [adsetId, setAdsetId] = useState("");
  const [pageId, setPageId] = useState("");
  const [link, setLink] = useState("https://tienda-demo.com");
  // Teléfono para adsets "web + llamadas" (precargado con el de Tienda Demo).
  const [phoneNumber, setPhoneNumber] = useState("11 5555 1234");

  // Creativo v2: textos editables + botón + mejoras automáticas.
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [linkDescription, setLinkDescription] = useState("");
  const [ctaType, setCtaType] = useState("LEARN_MORE");
  const [advantagePlus, setAdvantagePlus] = useState(false);
  const [igConnected, setIgConnected] = useState<boolean | null>(null);
  // IA: set de variantes para elegir + memoria de lo ya mostrado (para no repetir).
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiVariants, setAiVariants] = useState<CreativeVariant[]>([]);
  const [aiShown, setAiShown] = useState<CreativeVariant[]>([]);
  const [aiChosen, setAiChosen] = useState<string | null>(null);
  const [aiHint, setAiHint] = useState("");

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Record<string, VideoState>>({});
  const [errors, setErrors] = useState<{ video: string; message: string }[]>([]);
  const [createdCount, setCreatedCount] = useState(0);

  // Navega a una carpeta del Drive (newPath = ruta completa hasta esa carpeta).
  async function navigateTo(newPath: Option[]) {
    const target = newPath[newPath.length - 1];
    setLoadingVideos(true);
    setPath(newPath);
    try {
      const listing = await browseDrive(target.id);
      setFolders(listing.folders);
      setVideos(listing.videos);
    } catch {
      setFolders([]);
      setVideos([]);
    } finally {
      setLoadingVideos(false);
    }
  }

  // Carga inicial: raíz del Drive + páginas de Facebook (reales).
  useEffect(() => {
    navigateTo([DRIVE_ROOT]);
    listRealPages()
      .then((p) => {
        setPages(p);
        if (p[0]) setPageId(p[0].id);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Campañas reales + identidad de Instagram de la cuenta activa.
  useEffect(() => {
    if (!activeAccountId) return;
    listRealCampaigns(activeAccountId)
      .then((c) => {
        setCampaigns(c);
        setCampaignId(c[0]?.id ?? "");
      })
      .catch(() => setCampaigns([]));
    setIgConnected(null);
    checkInstagramIdentity(activeAccountId)
      .then(setIgConnected)
      .catch(() => setIgConnected(null));
  }, [activeAccountId]);

  // Adsets reales de la campaña elegida.
  useEffect(() => {
    if (!campaignId) {
      setAdsets([]);
      setAdsetId("");
      return;
    }
    listRealAdSets(campaignId)
      .then((a) => {
        setAdsets(a);
        // Por defecto, el primer adset compatible (sin requisito de teléfono).
        const compatible = a.find((x) => !needsPhone(x));
        setAdsetId(compatible?.id ?? a[0]?.id ?? "");
      })
      .catch(() => setAdsets([]));
  }, [campaignId]);

  useEffect(() => {
    if (products[0] && !productId) setProductId(products[0].id);
  }, [products, productId]);

  const product = products.find((p) => p.id === productId);

  // Al cambiar de producto: precargar el copy y el link, y limpiar lo de la IA.
  useEffect(() => {
    if (!product) return;
    setMessage(generateCopyForProduct(product).text);
    if (product.link) setLink(product.link);
    setAiVariants([]);
    setAiShown([]);
    setAiChosen(null);
    setAiError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  function toggle(video: DriveVideo) {
    if (running) return;
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(video.id)) next.delete(video.id);
      else next.set(video.id, video);
      return next;
    });
  }

  // Clic en una miniatura del Drive: en modo "files" selecciona/deselecciona; en
  // modo "placement" asigna a la ranura feed o vertical (solo videos).
  function onTileClick(v: DriveVideo) {
    if (running) return;
    if (mode === "files") {
      toggle(v);
      return;
    }
    if (v.isImage) return; // por ubicación es solo videos
    if (feedVideo?.id === v.id) return setFeedVideo(null);
    if (verticalVideo?.id === v.id) return setVerticalVideo(null);
    if (!feedVideo) setFeedVideo(v);
    else if (!verticalVideo) setVerticalVideo(v);
  }
  const isTileSelected = (v: DriveVideo) =>
    mode === "files" ? selected.has(v.id) : feedVideo?.id === v.id || verticalVideo?.id === v.id;

  // Assets efectivamente elegidos, según el modo (para IA, validación, oversize).
  const selectedAssets: DriveVideo[] =
    mode === "placement" ? [feedVideo, verticalVideo].filter(Boolean) as DriveVideo[] : [...selected.values()];

  // Genera un set de 3 variantes. `otraVuelta`=true evita repetir lo ya mostrado.
  async function generarConIA(otraVuelta = false) {
    if (!product) return;
    setAiLoading(true);
    setAiError(null);
    const evitar = otraVuelta ? aiShown : [];
    const res = await generateCreativeVariants({
      accountDbId: activeAccountId,
      producto: product.name,
      descripcion: product.description || undefined,
      videoNames: selectedAssets.map((v) => v.name),
      indicacion: aiHint.trim() || undefined,
      evitar,
    });
    if (res.error) {
      setAiError(res.error);
    } else if (res.variants.length > 0) {
      setAiVariants(res.variants);
      setAiShown((prev) => [...prev, ...res.variants]);
    } else {
      setAiError("La IA no devolvió variantes. Probá de nuevo.");
    }
    setAiLoading(false);
  }

  // Aplica una variante elegida a los 3 campos del creativo.
  function aplicarVariante(v: CreativeVariant) {
    setMessage(v.texto);
    setTitle(v.titulo);
    setLinkDescription(v.descripcionLink);
    setAiChosen(v.angulo + v.titulo);
  }

  // Validación de TODOS los datos obligatorios, con detalle de qué falta.
  const linkOk = /^https?:\/\/.+\..+/.test(link.trim());
  const selectedAdset = adsets.find((a) => a.id === adsetId);
  const selectedCampaign = campaigns.find((c) => c.id === campaignId);
  // Adset "web + llamadas": pide un teléfono válido en el anuncio.
  const phoneAdset = !!selectedAdset && needsPhone(selectedAdset);
  const phoneOk = !phoneAdset || phoneNumber.replace(/\D/g, "").length >= 8;
  const messageOk = message.trim().length > 0;
  // Modo por ubicación: necesita feed + vertical, y no convive con adsets de llamada.
  const placementReady = !!feedVideo && !!verticalVideo;
  const assetsOk = mode === "placement" ? placementReady : selected.size > 0;
  const placementPhoneConflict = mode === "placement" && phoneAdset;

  // Avisos pre-vuelo (no bloquean salvo el tamaño): evitan rechazos de Meta.
  const salesNoPixel =
    !!selectedCampaign &&
    isSalesObjective(selectedCampaign.objective) &&
    !!selectedAdset &&
    !selectedAdset.promoted_object?.pixel_id;
  const oversizeVideos = selectedAssets.filter((v) => v.sizeMb > MAX_VIDEO_MB);

  // Checklist de completitud (verde cuando está todo listo).
  const checklist: { label: string; ok: boolean; warn?: boolean; hint?: string }[] = [
    mode === "placement"
      ? { label: placementReady ? "Video feed + vertical elegidos" : "Elegí el video de feed y el vertical", ok: placementReady }
      : { label: `Archivo${selected.size === 1 ? "" : "s"} elegido${selected.size === 1 ? "" : "s"} (${selected.size})`, ok: selected.size > 0 },
    { label: "Producto", ok: !!product },
    { label: "Texto del anuncio", ok: messageOk },
    { label: "Campaña", ok: !!campaignId },
    { label: "Conjunto de anuncios", ok: !!adsetId },
    ...(phoneAdset
      ? [{ label: phoneOk ? "Teléfono para el botón de llamada" : "Falta el teléfono para llamadas", ok: phoneOk }]
      : []),
    { label: "Página de Facebook", ok: !!pageId },
    { label: "Link de destino válido", ok: linkOk },
    {
      label:
        igConnected === null
          ? "Instagram (detectando…)"
          : igConnected
            ? "Instagram detectado"
            : "Sin Instagram vinculado (el anuncio igual corre en Facebook)",
      ok: igConnected === true,
      warn: igConnected === false,
    },
  ];

  const canCreate =
    assetsOk &&
    !!product &&
    messageOk &&
    !!campaignId &&
    !!adsetId &&
    phoneOk &&
    !placementPhoneConflict &&
    !!pageId &&
    linkOk &&
    oversizeVideos.length === 0 &&
    !running;

  async function handleCreate() {
    if (!product) return;
    const campaign = campaigns.find((c) => c.id === campaignId);
    const adset = adsets.find((a) => a.id === adsetId);

    setRunning(true);
    setErrors([]);
    setCreatedCount(0);

    const base = {
      accountDbId: activeAccountId,
      campaignId,
      campaignName: campaign?.name ?? "",
      adsetId,
      adsetName: adset?.name ?? "",
      pageId,
      productId: product.id,
      link,
      title: title.trim() || undefined,
      linkDescription: linkDescription.trim() || undefined,
      ctaType,
      advantagePlus,
      copy: message.trim() || undefined,
      phoneNumber: phoneAdset ? phoneNumber : undefined,
    };

    let ok = 0;
    if (mode === "placement" && feedVideo && verticalVideo) {
      // UN anuncio con los dos videos (feed + vertical).
      setProgress({ [feedVideo.id]: "uploading", [verticalVideo.id]: "uploading" });
      try {
        const res = await createAdsFromDrive({
          ...base,
          videos: [],
          placement: {
            feed: { driveFileId: feedVideo.driveFileId, name: feedVideo.name },
            vertical: { driveFileId: verticalVideo.driveFileId, name: verticalVideo.name },
          },
        });
        const state: VideoState = res.errors.length > 0 ? "error" : "done";
        if (res.errors.length > 0) setErrors(res.errors);
        else ok = res.created.length;
        setProgress({ [feedVideo.id]: state, [verticalVideo.id]: state });
      } catch (e) {
        setErrors([{ video: feedVideo.name, message: e instanceof Error ? e.message : "Error desconocido" }]);
        setProgress({ [feedVideo.id]: "error", [verticalVideo.id]: "error" });
      }
    } else {
      // Un anuncio por archivo (video o foto), de a uno.
      const toCreate = [...selected.values()];
      setProgress(Object.fromEntries(toCreate.map((v) => [v.id, "wait" as const])));
      for (const asset of toCreate) {
        const id = asset.id;
        setProgress((p) => ({ ...p, [id]: "uploading" }));
        try {
          const res = await createAdsFromDrive({
            ...base,
            videos: [{ driveFileId: asset.driveFileId, name: asset.name, isImage: asset.isImage }],
          });
          if (res.errors.length > 0) {
            setErrors((e) => [...e, ...res.errors]);
            setProgress((p) => ({ ...p, [id]: "error" }));
          } else {
            ok += res.created.length;
            setProgress((p) => ({ ...p, [id]: "done" }));
          }
        } catch (e) {
          setErrors((errs) => [...errs, { video: asset.name, message: e instanceof Error ? e.message : "Error desconocido" }]);
          setProgress((p) => ({ ...p, [id]: "error" }));
        }
      }
    }

    setCreatedCount(ok);
    setRunning(false);
    await refresh().catch(() => {});
  }

  function reset() {
    setSelected(new Map());
    setFeedVideo(null);
    setVerticalVideo(null);
    setProgress({});
    setErrors([]);
    setCreatedCount(0);
  }

  const previewMessage = useMemo(() => message.trim(), [message]);

  return (
    <div>
      <PageHeader
        title="Subir y crear anuncios"
        subtitle="Elegí videos o fotos de tu Google Drive y creá anuncios reales en tu cuenta de Meta. Se crean pausados, los activás cuando quieras."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]">
        {/* Explorador de Drive con navegación por carpetas */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Videos y fotos en tu Drive</CardTitle>
            <Badge tone="primary">
              {mode === "placement" ? `${selectedAssets.length}/2 videos` : `${selected.size} elegidos`}
            </Badge>
          </CardHeader>
          <CardContent>
            {/* Modo de creación */}
            <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {([
                ["files", "Un anuncio por archivo"],
                ["placement", "Video por ubicación (FB/IG)"],
              ] as const).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => !running && setMode(m)}
                  disabled={running}
                  className={`min-h-11 rounded-lg border px-2 py-2 text-xs font-medium transition sm:min-h-0 ${
                    mode === m ? "border-primary bg-primary-soft text-primary" : "text-muted hover:border-slate-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {mode === "placement" && (
              <p className="mb-3 rounded-lg bg-primary-soft/40 p-2 text-xs text-muted">
                Elegí dos videos del <b>mismo contenido</b>: uno horizontal/cuadrado (para los feeds)
                y uno vertical 9:16 (para historias/reels). Meta muestra el correcto en cada lugar —
                en un solo anuncio.
              </p>
            )}

            {/* Migas de pan */}
            <div className="mb-3 flex flex-wrap items-center gap-1 text-sm">
              {path.map((crumb, i) => (
                <span key={crumb.id} className="flex items-center gap-1">
                  {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-soft" />}
                  <button
                    onClick={() => !running && navigateTo(path.slice(0, i + 1))}
                    disabled={loadingVideos || running}
                    className={
                      i === path.length - 1
                        ? "font-semibold text-foreground"
                        : "text-primary hover:underline"
                    }
                  >
                    {crumb.name}
                  </button>
                </span>
              ))}
            </div>

            {/* Selección acumulada entre carpetas (modo por archivo) */}
            {mode === "files" && selected.size > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {[...selected.values()].map((v) => (
                  <span
                    key={v.id}
                    className="flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary"
                  >
                    {v.name.length > 24 ? v.name.slice(0, 24) + "…" : v.name}
                    {!running && (
                      <button
                        onClick={() => toggle(v)}
                        aria-label={`Quitar ${v.name}`}
                        className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-primary/15"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}

            {/* Ranuras feed + vertical (modo por ubicación) */}
            {mode === "placement" && (
              <div className="mb-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                {([
                  ["Feed (horizontal/cuadrado)", feedVideo, () => setFeedVideo(null)],
                  ["Vertical (historias/reels)", verticalVideo, () => setVerticalVideo(null)],
                ] as const).map(([label, v, clear]) => (
                  <div key={label} className={`rounded-lg border p-2 ${v ? "border-primary bg-primary-soft/30" : "border-dashed"}`}>
                    <p className="font-semibold text-foreground">{label}</p>
                    {v ? (
                      <p className="mt-0.5 flex items-center justify-between gap-1 text-muted">
                        <span className="truncate">{v.name}</span>
                        {!running && (
                          <button
                            onClick={clear}
                            aria-label="Quitar"
                            className="-my-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-danger-soft"
                          >
                            <X className="h-3.5 w-3.5 shrink-0" />
                          </button>
                        )}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-muted-soft">Elegí un video de abajo ↓</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {loadingVideos ? (
              <div className="flex items-center justify-center gap-2 py-16 text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Leyendo tu Drive…
              </div>
            ) : folders.length === 0 && videos.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted">
                Esta carpeta no tiene videos ni subcarpetas.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {/* Carpetas primero, como en Drive */}
                {folders.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => navigateTo([...path, f])}
                    disabled={running}
                    className="group flex flex-col items-center justify-center gap-2 rounded-xl border bg-slate-50/60 px-2 py-6 text-center transition-all hover:border-primary/50 hover:bg-primary-soft/40"
                    title={`Abrir carpeta ${f.name}`}
                  >
                    <Folder className="h-7 w-7 text-primary/70 transition group-hover:text-primary" />
                    <span className="w-full truncate text-xs font-medium">{f.name}</span>
                  </button>
                ))}

                {videos.map((v) => {
                  const isSel = isTileSelected(v);
                  const state = progress[v.id];
                  // En modo "por ubicación" las fotos no se pueden elegir (es video).
                  const disabledTile = running || (mode === "placement" && v.isImage);
                  const slot = mode === "placement" ? (feedVideo?.id === v.id ? "Feed" : verticalVideo?.id === v.id ? "Vertical" : null) : null;
                  return (
                    <button
                      key={v.id}
                      onClick={() => onTileClick(v)}
                      disabled={disabledTile}
                      className={`group relative overflow-hidden rounded-xl border text-left transition-all ${
                        isSel ? "border-primary ring-2 ring-primary/30" : "hover:border-slate-300"
                      } ${mode === "placement" && v.isImage ? "opacity-40" : ""}`}
                    >
                      <div className="flex aspect-video items-center justify-center overflow-hidden bg-slate-100">
                        {v.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={v.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                        ) : v.isImage ? (
                          <ImageIcon className="h-6 w-6 text-slate-400" />
                        ) : (
                          <Film className="h-6 w-6 text-slate-400" />
                        )}
                      </div>
                      {v.isImage && (
                        <span className="absolute left-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Foto
                        </span>
                      )}
                      {slot && (
                        <span className="absolute left-2 bottom-9 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {slot}
                        </span>
                      )}
                      <div className="p-2">
                        <p className="truncate text-xs font-medium">{v.name}</p>
                        <p className="text-[11px] text-muted">
                          {v.durationSec > 0 ? `${v.durationSec}s · ` : ""}
                          {v.sizeMb > 0 ? `${v.sizeMb} MB` : ""}
                        </p>
                      </div>
                      {isSel && (
                        <div
                          className={`absolute right-2 top-2 rounded-full p-0.5 text-white ${
                            state === "error" ? "bg-danger" : "bg-primary"
                          }`}
                        >
                          {state === "uploading" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : state === "error" ? (
                            <XCircle className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Configuración */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Configuración del anuncio</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Producto (define el copy)</Label>
                <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                  {products.length === 0 && <option value="">— Creá un producto primero —</option>}
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>

              {/* Generador con IA: 3 variantes con ángulos distintos, elegís una */}
              <div className="rounded-xl border border-primary/40 bg-primary-soft/30 p-3">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                  <Wand2 className="h-4 w-4" /> Escribir el anuncio con IA
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Genera 3 versiones con ángulos distintos (cada una con su texto, titular y
                  descripción). Elegí la que más te guste y editala si querés.
                </p>
                <Input
                  className="mt-2 h-11 sm:h-9"
                  placeholder="Indicación opcional (ej: mencioná el hot sale / es para regalo)"
                  value={aiHint}
                  onChange={(e) => setAiHint(e.target.value)}
                />
                <Button
                  size="sm"
                  type="button"
                  className="mt-2 w-full"
                  onClick={() => generarConIA(false)}
                  disabled={aiLoading || !product}
                >
                  {aiLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Escribiendo…
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-4 w-4" /> Generar 3 versiones con IA
                    </>
                  )}
                </Button>
                {aiError && <p className="mt-2 text-xs text-danger">{aiError}</p>}
                {aiVariants.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {aiVariants.map((v, i) => {
                      const chosen = aiChosen === v.angulo + v.titulo;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => aplicarVariante(v)}
                          className={`block w-full rounded-lg border bg-surface p-2.5 text-left text-xs transition ${
                            chosen ? "border-primary ring-2 ring-primary/30" : "hover:border-primary/40"
                          }`}
                        >
                          <span className="flex items-center justify-between">
                            <Badge tone="primary">{v.angulo}</Badge>
                            {chosen && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                          </span>
                          <span className="mt-1.5 block whitespace-pre-line leading-snug">{v.texto}</span>
                          <span className="mt-1.5 block font-semibold">{v.titulo}</span>
                          <span className="block text-muted">{v.descripcionLink}</span>
                        </button>
                      );
                    })}
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      className="w-full"
                      onClick={() => generarConIA(true)}
                      disabled={aiLoading}
                    >
                      {aiLoading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> Pensando otras…
                        </>
                      ) : (
                        "Otra vuelta (3 distintas)"
                      )}
                    </Button>
                  </div>
                )}
              </div>

              {/* Texto principal (editable, precargado del producto o de la IA) */}
              <div>
                <Label>Texto del anuncio</Label>
                <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
              </div>

              {/* Titular + descripción del link */}
              <div className="grid gap-3">
                <div>
                  <Label>Titular (headline)</Label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: Recuperá el filo de tus cuchillos"
                  />
                </div>
                <div>
                  <Label>Descripción del link</Label>
                  <Input
                    value={linkDescription}
                    onChange={(e) => setLinkDescription(e.target.value)}
                    placeholder="Ej: Envíos a todo el país"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label>Botón</Label>
                  <Select value={ctaType} onChange={(e) => setCtaType(e.target.value)}>
                    {CTA_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Link de destino</Label>
                  <Input value={link} onChange={(e) => setLink(e.target.value)} />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <Label className="mb-0">Campaña (real, de tu cuenta)</Label>
                  {(() => {
                    const b = statusBadge(selectedCampaign);
                    return b ? <Badge tone={b.tone}>{b.label}</Badge> : null;
                  })()}
                </div>
                <Select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                  {campaigns.length === 0 && <option value="">— Sin campañas —</option>}
                  {campaigns.map((c) => {
                    const b = statusBadge(c);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {b && b.tone !== "success" ? ` · ${b.label.toLowerCase()}` : ""}
                      </option>
                    );
                  })}
                </Select>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <Label className="mb-0">Conjunto de anuncios</Label>
                  {(() => {
                    const b = statusBadge(selectedAdset);
                    return b ? <Badge tone={b.tone}>{b.label}</Badge> : null;
                  })()}
                </div>
                <Select value={adsetId} onChange={(e) => setAdsetId(e.target.value)}>
                  {adsets.length === 0 && <option value="">— Sin adsets —</option>}
                  {adsets.map((a) => {
                    const b = statusBadge(a);
                    return (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {b && b.tone !== "success" ? ` · ${b.label.toLowerCase()}` : ""}
                        {needsPhone(a) ? " — ✆ con llamada" : ""}
                      </option>
                    );
                  })}
                </Select>
              </div>

              {/* Teléfono: solo para adsets "web + llamadas" */}
              {phoneAdset && (
                <div className="rounded-lg border border-primary/30 bg-primary-soft/30 p-3">
                  <Label className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" /> Teléfono para el botón de llamada
                  </Label>
                  <Input
                    type="tel"
                    inputMode="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="11 5555 1234"
                  />
                  <p className="mt-1 text-xs text-muted">
                    Este conjunto muestra un botón de llamar. El anuncio va a web y con opción de
                    llamada a este número.
                  </p>
                </div>
              )}
              <div>
                <Label>Página de Facebook</Label>
                <Select value={pageId} onChange={(e) => setPageId(e.target.value)}>
                  {pages.length === 0 && <option value="">— No vimos páginas —</option>}
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>

              {/* Mejoras automáticas de Meta (Advantage+) */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3">
                <input
                  type="checkbox"
                  checked={advantagePlus}
                  onChange={(e) => setAdvantagePlus(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span className="text-xs">
                  <span className="font-semibold">Mejoras automáticas de Meta (Advantage+)</span>
                  <span className="block text-muted">
                    Deja que Meta retoque el anuncio (música, filtros, variantes de texto). Apagado =
                    tu anuncio tal cual, como los clásicos.
                  </span>
                </span>
              </label>

              {previewMessage && (
                <div className="rounded-lg bg-primary-soft/60 p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Sparkles className="h-3.5 w-3.5" /> Vista previa del texto
                  </p>
                  <p className="whitespace-pre-line text-sm leading-snug">{previewMessage}</p>
                  {title.trim() && <p className="mt-2 text-sm font-semibold">{title.trim()}</p>}
                  {linkDescription.trim() && (
                    <p className="text-xs text-muted">{linkDescription.trim()}</p>
                  )}
                </div>
              )}

              {/* Avisos pre-vuelo: previenen rechazos de Meta antes de crear */}
              {!running && createdCount === 0 && oversizeVideos.length > 0 && (
                <div className="rounded-lg bg-danger-soft p-3 text-xs text-danger">
                  {oversizeVideos.length === 1 ? "Un video supera" : `${oversizeVideos.length} videos superan`}{" "}
                  el máximo de {MAX_VIDEO_MB / 1000} GB que acepta Meta. Quitalos o comprimilos.
                </div>
              )}
              {!running && createdCount === 0 && salesNoPixel && (
                <div className="rounded-lg bg-warning-soft p-3 text-xs text-warning">
                  Esta campaña optimiza a <span className="font-semibold">ventas</span> pero el conjunto
                  elegido no tiene píxel configurado. El anuncio se crea igual, pero Meta no va a poder
                  optimizar a compras hasta que le asignes el píxel desde el Administrador de anuncios.
                </div>
              )}
              {!running && createdCount === 0 && placementPhoneConflict && (
                <div className="rounded-lg bg-danger-soft p-3 text-xs text-danger">
                  El modo &quot;video por ubicación&quot; no funciona con conjuntos de llamada. Elegí un
                  conjunto solo web, o cambiá al modo &quot;un anuncio por archivo&quot;.
                </div>
              )}

              {errors.length > 0 && (
                <div className="space-y-1 rounded-lg bg-danger-soft p-3 text-xs text-danger">
                  {errors.map((e, i) => (
                    <p key={i}>
                      <span className="font-medium">{e.video}:</span> {e.message}
                    </p>
                  ))}
                </div>
              )}

              <div className="sticky bottom-0 z-10 -mx-5 border-t bg-surface px-5 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
              {createdCount > 0 && !running ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-lg bg-success-soft p-3 text-sm text-success">
                    <CheckCircle2 className="h-4 w-4" />
                    {createdCount} anuncio(s) creados (pausados) en tu cuenta de Meta.
                  </div>
                  <Button variant="outline" className="w-full" onClick={reset}>
                    Crear más
                  </Button>
                </div>
              ) : (
                <Button className="w-full" disabled={!canCreate} onClick={handleCreate}>
                  {running ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Creando… (puede tardar unos
                      minutos)
                    </>
                  ) : mode === "placement" ? (
                    <>Crear 1 anuncio por ubicación</>
                  ) : (
                    <>Crear {selected.size > 0 ? selected.size : ""} anuncio(s) reales</>
                  )}
                </Button>
              )}
              </div>

              {/* Checklist de completitud (reemplaza el aviso de "falta:") */}
              {!running && createdCount === 0 && (
                <ul className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs">
                  {checklist.map((c) => (
                    <li key={c.label} className="flex items-center gap-1.5">
                      {c.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                      ) : c.warn ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />
                      ) : (
                        <Circle className="h-3.5 w-3.5 shrink-0 text-muted-soft" />
                      )}
                      <span className={c.ok ? "text-muted" : c.warn ? "text-warning" : "text-foreground"}>
                        {c.label}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <p className="flex items-center gap-1.5 text-xs text-muted">
                <ShieldCheck className="h-3 w-3 shrink-0" /> Los anuncios se crean PAUSADOS: no
                gastan nada hasta que los actives vos.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
