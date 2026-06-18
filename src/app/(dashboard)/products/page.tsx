"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { generateCopies } from "@/app/actions";
import { productSchema } from "@/lib/validation";
import { generateCopyForProduct, extractVariables } from "@/lib/copies";
import type { Product } from "@/lib/types";
import { PageHeader } from "@/components/shared";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  IconButton,
  Input,
  Textarea,
  Label,
  Badge,
} from "@/components/ui";
import { Package, Plus, Pencil, Trash2, Sparkles, X, Wand2, Loader2, Check } from "lucide-react";

export default function ProductsPage() {
  const products = useStore((s) => s.products);
  const ads = useStore((s) => s.ads);
  const addProduct = useStore((s) => s.addProduct);
  const updateProduct = useStore((s) => s.updateProduct);
  const deleteProduct = useStore((s) => s.deleteProduct);

  const [editing, setEditing] = useState<Product | null>(null);
  const [creating, setCreating] = useState(false);

  function adsUsing(productId: string) {
    return ads.filter((a) => a.productId === productId).length;
  }

  function handleDelete(p: Product) {
    const inUse = adsUsing(p.id);
    const msg = inUse
      ? `"${p.name}" está usado por ${inUse} anuncio(s) ya creados (conservan su copy). ¿Eliminar el producto?`
      : `¿Eliminar el producto "${p.name}"?`;
    if (confirm(msg)) deleteProduct(p.id);
  }

  return (
    <div>
      <PageHeader
        title="Productos"
        subtitle="Cada producto define el template de copy con variables que se completa solo al crear anuncios."
        actions={
          !creating && !editing ? (
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Nuevo producto
            </Button>
          ) : undefined
        }
      />

      {(creating || editing) && (
        <div className="mb-6">
          <ProductForm
            initial={editing ?? undefined}
            onCancel={() => {
              setCreating(false);
              setEditing(null);
            }}
            onSave={(data) => {
              if (editing) updateProduct(editing.id, data);
              else addProduct(data);
              setCreating(false);
              setEditing(null);
            }}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {products.map((p) => {
          const { text, missing } = generateCopyForProduct(p);
          const inUse = adsUsing(p.id);
          return (
            <Card key={p.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="brand-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-soft">
                    <Package className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle className="text-sm">{p.name}</CardTitle>
                    <p className="text-xs text-muted">
                      CTA: {p.defaultCta} · {inUse} anuncio(s)
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2 sm:gap-1">
                  <Button size="icon" variant="ghost" onClick={() => { setCreating(false); setEditing(p); }}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => handleDelete(p)}>
                    <Trash2 className="h-4 w-4 text-danger" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {p.description && <p className="text-sm text-muted">{p.description}</p>}
                <div className="rounded-lg bg-primary-soft/60 p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Sparkles className="h-3.5 w-3.5" /> Copy generado
                  </p>
                  <p className="text-sm leading-snug">{text}</p>
                </div>
                {missing.length > 0 && (
                  <Badge tone="warning">Variables sin valor: {missing.join(", ")}</Badge>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(p.variables).map(([k, v]) => (
                    <span key={k} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-muted">
                      <span className="font-mono font-medium text-foreground">{`{${k}}`}</span> = {v}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {products.length === 0 && !creating && (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted">
            No hay productos. Creá el primero para poder generar anuncios con copy dinámico.
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ---- Formulario de alta/edición ----
function ProductForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Product;
  onSave: (data: Omit<Product, "id">) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [copyTemplate, setCopyTemplate] = useState(
    initial?.copyTemplate ?? "{producto} 🚀 {beneficio}. {cta}",
  );
  const [defaultCta, setDefaultCta] = useState(initial?.defaultCta ?? "Comprar ahora");
  const [link, setLink] = useState(initial?.link ?? "");
  const [variables, setVariables] = useState<{ key: string; value: string }[]>(
    initial
      ? Object.entries(initial.variables).map(([key, value]) => ({ key, value }))
      : [{ key: "beneficio", value: "" }],
  );
  const [error, setError] = useState<string | null>(null);

  // IA copywriting
  const [tono, setTono] = useState("");
  const [precio, setPrecio] = useState(initial?.variables?.precio ?? "");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiVariants, setAiVariants] = useState<{ titulo: string; texto: string }[]>([]);

  async function generarConIA() {
    setAiLoading(true);
    setAiError(null);
    setAiVariants([]);
    const beneficio = variables.find((v) => v.key === "beneficio")?.value || "";
    const res = await generateCopies({
      producto: name || "mi producto",
      descripcion: description || undefined,
      beneficio: beneficio || undefined,
      precio: precio || undefined,
      tono: tono || undefined,
      cta: defaultCta || undefined,
    });
    if (res.error) setAiError(res.error);
    else setAiVariants(res.variants);
    setAiLoading(false);
  }

  const draft: Product = useMemo(
    () => ({
      id: "draft",
      name: name || "Mi producto",
      description,
      copyTemplate,
      defaultCta,
      variables: Object.fromEntries(
        variables.filter((v) => v.key.trim()).map((v) => [v.key.trim(), v.value]),
      ),
    }),
    [name, description, copyTemplate, defaultCta, variables],
  );

  const preview = generateCopyForProduct(draft);
  const templateVars = extractVariables(copyTemplate).filter(
    (v) => v !== "producto" && v !== "cta",
  );

  function submit() {
    const data = {
      name,
      description,
      copyTemplate,
      defaultCta,
      variables: draft.variables,
      link: link.trim(),
    };
    const parsed = productSchema.safeParse(data);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Datos inválidos");
      return;
    }
    setError(null);
    onSave(data);
  }

  return (
    <Card className="border-primary/40">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{initial ? `Editar: ${initial.name}` : "Nuevo producto"}</CardTitle>
        <Button size="icon" variant="ghost" onClick={onCancel}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label>Nombre</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Afilador Pro" />
              </div>
              <div>
                <Label>CTA por defecto</Label>
                <Input value={defaultCta} onChange={(e) => setDefaultCta(e.target.value)} />
              </div>
            </div>
            <div>
              <Label>Descripción</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Qué es / para qué sirve" />
            </div>
            <div>
              <Label>
                Link de destino{" "}
                <span className="font-normal text-muted">— a dónde lleva el anuncio (se precarga al crear)</span>
              </Label>
              <Input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://tienda-demo.com/afilador"
              />
            </div>

            {/* Copywriter con IA */}
            <div className="rounded-xl border border-primary/40 bg-primary-soft/40 p-3">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                <Wand2 className="h-4 w-4" /> Escribir el copy con IA
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Completá el nombre y la descripción arriba, y la IA te escribe 3 copies. Elegí el que más te guste.
              </p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  className="h-11 sm:h-9"
                  placeholder="Precio (ej: $14.999)"
                  value={precio}
                  onChange={(e) => setPrecio(e.target.value)}
                />
                <Input
                  className="h-11 sm:h-9"
                  placeholder="Tono (ej: cercano, urgente)"
                  value={tono}
                  onChange={(e) => setTono(e.target.value)}
                />
              </div>
              <Button
                size="sm"
                className="mt-2 w-full"
                onClick={generarConIA}
                disabled={aiLoading || !name.trim()}
                type="button"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Escribiendo…
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" /> Generar 3 copies con IA
                  </>
                )}
              </Button>
              {aiError && <p className="mt-2 text-xs text-danger">{aiError}</p>}
              {aiVariants.length > 0 && (
                <div className="mt-2 space-y-2">
                  {aiVariants.map((v, i) => {
                    const chosen = copyTemplate === v.texto;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setCopyTemplate(v.texto)}
                        className={`block w-full rounded-lg border bg-surface p-2.5 text-left text-xs transition ${
                          chosen ? "border-primary ring-2 ring-primary/30" : "hover:border-primary/40"
                        }`}
                      >
                        <span className="flex items-center justify-between">
                          <span className="font-semibold text-primary">{v.titulo}</span>
                          {chosen && <Check className="h-3.5 w-3.5 text-primary" />}
                        </span>
                        <span className="mt-1 block whitespace-pre-line leading-snug">{v.texto}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <Label>
                Copy del anuncio{" "}
                <span className="font-normal text-muted">
                  — generado por IA, o escribilo a mano (podés usar {"{producto}"}, {"{cta}"})
                </span>
              </Label>
              <Textarea
                rows={4}
                value={copyTemplate}
                onChange={(e) => setCopyTemplate(e.target.value)}
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <Label className="mb-0">Variables</Label>
                <button
                  onClick={() => setVariables((vs) => [...vs, { key: "", value: "" }])}
                  className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <Plus className="h-3 w-3" /> Agregar
                </button>
              </div>
              <div className="space-y-2">
                {variables.map((v, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <Input
                      className="h-11 w-28 font-mono text-xs sm:h-9 sm:w-36"
                      placeholder="nombre"
                      value={v.key}
                      onChange={(e) =>
                        setVariables((vs) => vs.map((x, idx) => (idx === i ? { ...x, key: e.target.value } : x)))
                      }
                    />
                    <Input
                      className="h-11 flex-1 sm:h-9"
                      placeholder="valor"
                      value={v.value}
                      onChange={(e) =>
                        setVariables((vs) => vs.map((x, idx) => (idx === i ? { ...x, value: e.target.value } : x)))
                      }
                    />
                    <IconButton
                      onClick={() => setVariables((vs) => vs.filter((_, idx) => idx !== i))}
                      className="hover:text-danger"
                      aria-label="Quitar variable"
                    >
                      <X className="h-4 w-4" />
                    </IconButton>
                  </div>
                ))}
              </div>
              {templateVars.length > 0 && (
                <p className="mt-2 text-xs text-muted">
                  Variables en el template: {templateVars.map((v) => `{${v}}`).join(", ")}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl bg-primary-soft/60 p-4">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" /> Preview en vivo
              </p>
              <p className="text-sm leading-relaxed">{preview.text}</p>
            </div>
            {preview.missing.length > 0 && (
              <Badge tone="warning">Sin valor: {preview.missing.join(", ")}</Badge>
            )}
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="sticky bottom-0 -mx-5 flex gap-2 border-t bg-surface px-5 py-3 sm:static sm:mx-0 sm:border-0 sm:px-0 sm:py-0">
              <Button className="flex-1" onClick={submit}>
                {initial ? "Guardar cambios" : "Crear producto"}
              </Button>
              <Button variant="outline" onClick={onCancel}>
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
