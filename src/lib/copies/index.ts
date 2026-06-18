import type { Product } from "@/lib/types";

/**
 * Generación de copies dinámicos (SPEC sección 6.3).
 *
 * Toma un template con variables entre llaves —p.ej. "{producto} a {precio}"—
 * y las reemplaza con los valores provistos. Punto de extensión: en el futuro
 * se podrían generar variantes con un LLM, pero el MVP es puramente determinístico.
 */

const VARIABLE_RE = /\{([a-zA-Z0-9_]+)\}/g;

export interface GenerateCopyResult {
  text: string;
  /** Variables del template que no encontraron valor. */
  missing: string[];
}

/** Devuelve los nombres de variables presentes en un template, sin duplicados. */
export function extractVariables(template: string): string[] {
  const found = new Set<string>();
  for (const match of template.matchAll(VARIABLE_RE)) {
    found.add(match[1]);
  }
  return [...found];
}

/**
 * Reemplaza las variables del template con los valores dados.
 * Las variables sin valor se dejan tal cual ("{x}") y se reportan en `missing`.
 */
export function generateCopy(
  template: string,
  variables: Record<string, string | number>,
): GenerateCopyResult {
  const missing: string[] = [];
  const text = template.replace(VARIABLE_RE, (whole, name: string) => {
    const value = variables[name];
    if (value === undefined || value === null || value === "") {
      if (!missing.includes(name)) missing.push(name);
      return whole;
    }
    return String(value);
  });
  return { text, missing };
}

/** Genera el copy de un anuncio para un producto, mezclando variables extra (p.ej. precio del día). */
export function generateCopyForProduct(
  product: Product,
  extra: Record<string, string | number> = {},
): GenerateCopyResult {
  return generateCopy(product.copyTemplate, {
    producto: product.name,
    cta: product.defaultCta,
    ...product.variables,
    ...extra,
  });
}
