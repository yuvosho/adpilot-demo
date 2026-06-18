import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * Copywriting con IA (Claude) para anuncios de Meta Ads.
 *
 * Motor v2: genera SETS de 3 variantes COMPLETAS y coherentes (texto principal +
 * titular + descripción del link), cada una con un ángulo creativo DISTINTO y
 * forzado. Se apoya en contexto rico —brief de marca, copies que YA convierten,
 * nombre del video— para escribir específico de la marca, no genérico.
 *
 * Modelo por defecto: Sonnet 4.6 (pedido del usuario: Opus es muy caro).
 * ~$0,02 por generación. Override con ANTHROPIC_MODEL.
 * OJO: NO mandar `temperature` — la variedad se logra por prompt (ángulos
 * forzados + ejemplos + "no repitas"), no por sampling.
 */

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";

/** Brief de marca por defecto (Tienda Demo) si el usuario todavía no cargó el suyo. */
export const DEFAULT_BRAND_BRIEF = `Marca: Tienda Demo — bazar de artículos para el hogar y la cocina, con foco en productos que resuelven problemas cotidianos.
Producto estrella: afilador de cuchillos (recupera el filo en segundos, sin ser experto).
Público: gente que cocina en casa, valora lo práctico y el buen precio; argentina, ticket accesible, compra por impulso desde el celular.
Diferenciales: practicidad, resultado inmediato y visible, envíos a todo el país, cuotas.
Tono: rioplatense (voseo), cercano y canchero, directo, sin vueltas. Habla como un amigo que sabe de cocina, no como una marca corporativa.
Evitar: sonar a inteligencia artificial, promesas vacías, exceso de emojis, tecnicismos.`;

// ---------- tipos públicos ----------

export interface CreativeBrief {
  producto: string;
  descripcion?: string;
  precio?: string;
  /** Brief de marca (voz, público, diferenciales). Si falta, se usa el default. */
  brandBrief?: string;
  /** Copies que ya convierten en la cuenta — ejemplos reales para imitar el estilo. */
  winners?: string[];
  /** Nombres de los videos elegidos: casi siempre revelan el ángulo del material. */
  videoNames?: string[];
  /** Indicación libre del usuario para esta generación. */
  indicacion?: string;
}

export interface CreativeVariant {
  /** Etiqueta corta del ángulo usado (ej: "Problema → solución"). */
  angulo: string;
  /** Texto principal del anuncio (la copy que va arriba del video). */
  texto: string;
  /** Titular / headline (≤40 caracteres idealmente). */
  titulo: string;
  /** Descripción que va bajo el titular (≤30 caracteres idealmente). */
  descripcionLink: string;
}

export interface GenerateSetOpts {
  /** Variantes ya mostradas en la sesión: el prompt evita repetir sus ángulos/ganchos. */
  evitar?: CreativeVariant[];
}

// ---------- ángulos creativos ----------

const ANGLES: { key: string; label: string; desc: string }[] = [
  { key: "problema-solucion", label: "Problema → solución", desc: "Nombrá un problema concreto y cotidiano del público y mostrá cómo el producto lo resuelve." },
  { key: "pov-historia", label: "POV / historia", desc: "Primera persona, micro-historia ('Pasé de esto a esto'). Que se sienta vivido, no publicitario." },
  { key: "prueba-social", label: "Prueba social", desc: "Lo que ya viven otros clientes; sensación de que todos lo están usando." },
  { key: "urgencia-oferta", label: "Urgencia / oferta", desc: "Una razón real para actuar ya (oferta, stock, fecha). Sin urgencia falsa." },
  { key: "dato-contraintuitivo", label: "Dato que sorprende", desc: "Un dato o verdad contraintuitiva que reencuadra el producto y frena el scroll." },
  { key: "antes-despues", label: "Antes / después", desc: "Contraste tangible y específico entre el antes y el después." },
  { key: "objecion", label: "Objeción respondida", desc: "Anticipá y respondé la objeción típica que frena la compra." },
  { key: "humor-seco", label: "Humor seco", desc: "Tono canchero, humor seco rioplatense. Que cause gracia sin payasear ni perder la venta." },
  { key: "regalo", label: "Idea de regalo", desc: "Posicionalo como el regalo perfecto para alguien puntual." },
  { key: "comparacion", label: "Comparación", desc: "Compará contra la alternativa vieja, cara o molesta que el público ya conoce." },
];

/**
 * Elige `n` ángulos DISTINTOS según la ronda (deriva de cuántas variantes ya se
 * mostraron). Determinístico: "otra vuelta" trae ángulos nuevos, no repetidos.
 */
function pickAngles(alreadyShown: number, n = 3): typeof ANGLES {
  const round = Math.floor(alreadyShown / n);
  return Array.from({ length: n }, (_, i) => ANGLES[(round * n + i) % ANGLES.length]);
}

// ---------- prompt ----------

const SYSTEM = `Sos un copywriter senior de respuesta directa (DR), especializado en Meta Ads (Facebook e Instagram) para ecommerce en Argentina. Escribís copy que frena el scroll y vende.

Reglas de oro:
- Gancho en las PRIMERAS 5 palabras. Si la primera línea no para el pulgar, perdiste.
- Específico > genérico SIEMPRE. "Filo nuevo en 30 segundos" gana a "rápido y fácil". Usá números, situaciones concretas, sensaciones.
- Escribí como una persona real, en español rioplatense (voseo). Que NO suene a IA ni a marca corporativa.
- Una sola idea por anuncio, llevada a fondo.
- Emojis con cuentagotas (0 a 2) y solo si suman. Saltos de línea para que respire.

PROHIBIDO (son clichés de IA, no los uses): "Descubrí…", "No te lo pierdas", "¿Sabías que…?", "ideal para", "lleva tu cocina al siguiente nivel", "transformá tu…", superlativos vacíos ("el mejor", "increíble", "revolucionario"), hashtags genéricos, promesas que no se pueden cumplir.

Cada variante que generes debe usar el ÁNGULO que se te asigna —de verdad, no de nombre— y debe ser claramente distinta de las otras en gancho, estructura y ritmo. El titular y la descripción del link tienen que acompañar al texto, no contradecirlo.`;

const SCHEMA = {
  type: "object",
  properties: {
    variantes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          angulo: { type: "string", description: "Etiqueta corta del ángulo usado (la que se te asignó)" },
          texto: { type: "string", description: "El texto principal del anuncio, completo y listo para pegar" },
          titulo: { type: "string", description: "Titular / headline con gancho, máximo 40 caracteres" },
          descripcionLink: { type: "string", description: "Descripción breve de refuerzo bajo el titular, máximo 30 caracteres" },
        },
        required: ["angulo", "texto", "titulo", "descripcionLink"],
        additionalProperties: false,
      },
    },
  },
  required: ["variantes"],
  additionalProperties: false,
} as const;

function buildUserMessage(brief: CreativeBrief, angles: typeof ANGLES, evitar: CreativeVariant[]): string {
  const parts: string[] = [];

  parts.push(`## Marca\n${(brief.brandBrief ?? "").trim() || DEFAULT_BRAND_BRIEF}`);

  const prod = [
    `Producto: ${brief.producto}`,
    brief.descripcion && `Descripción: ${brief.descripcion}`,
    brief.precio && `Precio: ${brief.precio}`,
  ].filter(Boolean).join("\n");
  parts.push(`## Producto a promocionar\n${prod}`);

  if (brief.videoNames?.length) {
    parts.push(
      `## Video del anuncio\nEl/los video(s) se llaman: ${brief.videoNames.join(", ")}. ` +
        `El nombre suele revelar el ángulo del material — aprovechalo si tiene sentido.`,
    );
  }

  if (brief.winners?.length) {
    parts.push(
      `## Anuncios que YA convierten para esta marca (imitá el ESTILO y la voz, NO copies las frases)\n` +
        brief.winners.map((w, i) => `${i + 1}. ${w.trim()}`).join("\n\n"),
    );
  }

  if (brief.indicacion?.trim()) {
    parts.push(`## Indicación puntual para esta tanda\n${brief.indicacion.trim()}`);
  }

  if (evitar.length) {
    parts.push(
      `## Ya mostradas en esta sesión — NO repitas estos ángulos, ganchos ni frases\n` +
        evitar.map((v) => `- (${v.angulo}) ${v.titulo} — ${v.texto.slice(0, 80)}…`).join("\n"),
    );
  }

  parts.push(
    `## Tu tarea\nGenerá EXACTAMENTE ${angles.length} variantes, una por cada ángulo, en este orden:\n` +
      angles.map((a, i) => `${i + 1}. ${a.label}: ${a.desc}`).join("\n") +
      `\n\nCada variante: texto principal + titular (≤40 caracteres) + descripción del link (≤30 caracteres). Que las tres piezas de una variante vayan juntas en idea y tono.`,
  );

  return parts.join("\n\n");
}

// ---------- generación ----------

/** Genera 3 variantes creativas completas (texto + titular + descripción). */
export async function generateCreativeSet(
  brief: CreativeBrief,
  opts: GenerateSetOpts = {},
): Promise<CreativeVariant[]> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("Falta configurar ANTHROPIC_API_KEY para usar la IA.");
  const client = new Anthropic({ apiKey });

  const evitar = opts.evitar ?? [];
  const angles = pickAngles(evitar.length, 3);

  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    messages: [{ role: "user", content: buildUserMessage(brief, angles, evitar) }],
    output_config: { format: { type: "json_schema", schema: SCHEMA } },
  });

  const textBlock = res.content.find((b) => b.type === "text");
  const raw = textBlock && "text" in textBlock ? textBlock.text : "{}";
  const data = JSON.parse(raw) as { variantes?: CreativeVariant[] };
  return (data.variantes ?? [])
    .map((v) => ({
      angulo: (v.angulo ?? "").trim(),
      texto: (v.texto ?? "").trim(),
      titulo: (v.titulo ?? "").trim(),
      descripcionLink: (v.descripcionLink ?? "").trim(),
    }))
    .filter((v) => v.texto)
    .slice(0, 3);
}

// ---------- compatibilidad: copies para la página de Productos ----------

export interface CopyBrief {
  producto: string;
  descripcion?: string;
  beneficio?: string;
  precio?: string;
  publico?: string;
  tono?: string;
  cta?: string;
  brandBrief?: string;
  winners?: string[];
}

export interface CopyVariant {
  titulo: string;
  texto: string;
}

/** 3 copies para /products: ahora pasan por el mismo motor (ángulos + marca). */
export async function generateAdCopies(brief: CopyBrief): Promise<CopyVariant[]> {
  const set = await generateCreativeSet({
    producto: brief.producto,
    descripcion: brief.descripcion || brief.beneficio || undefined,
    precio: brief.precio,
    brandBrief: brief.brandBrief,
    winners: brief.winners,
    indicacion: brief.tono ? `Tono deseado: ${brief.tono}.` : undefined,
  });
  return set.map((v) => ({ titulo: v.angulo, texto: v.texto }));
}
