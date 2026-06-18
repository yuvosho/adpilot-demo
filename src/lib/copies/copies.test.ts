import { describe, it, expect } from "vitest";
import { extractVariables, generateCopy, generateCopyForProduct } from "@/lib/copies";
import type { Product } from "@/lib/types";

describe("extractVariables", () => {
  it("encuentra variables únicas", () => {
    expect(extractVariables("{a} y {b} y {a}")).toEqual(["a", "b"]);
  });
  it("devuelve vacío sin variables", () => {
    expect(extractVariables("texto plano")).toEqual([]);
  });
});

describe("generateCopy", () => {
  it("reemplaza variables presentes", () => {
    const { text, missing } = generateCopy("{producto} a {precio}", {
      producto: "Afilador",
      precio: "$10",
    });
    expect(text).toBe("Afilador a $10");
    expect(missing).toEqual([]);
  });

  it("reporta variables faltantes y las deja intactas", () => {
    const { text, missing } = generateCopy("{producto} a {precio}", { producto: "Afilador" });
    expect(text).toBe("Afilador a {precio}");
    expect(missing).toEqual(["precio"]);
  });

  it("acepta valores numéricos", () => {
    const { text } = generateCopy("Quedan {n} unidades", { n: 5 });
    expect(text).toBe("Quedan 5 unidades");
  });

  it("trata string vacío como faltante", () => {
    const { missing } = generateCopy("{x}", { x: "" });
    expect(missing).toEqual(["x"]);
  });
});

describe("generateCopyForProduct", () => {
  const product: Product = {
    id: "p1",
    name: "Afilador Pro",
    description: "",
    copyTemplate: "{producto} — {beneficio}. {cta}",
    defaultCta: "Comprar",
    variables: { beneficio: "filo perfecto" },
  };

  it("mezcla nombre, cta y variables del producto", () => {
    const { text, missing } = generateCopyForProduct(product);
    expect(text).toBe("Afilador Pro — filo perfecto. Comprar");
    expect(missing).toEqual([]);
  });

  it("permite sobreescribir con variables extra (precio del día)", () => {
    const p = { ...product, copyTemplate: "{producto} a {precio}" };
    const { text } = generateCopyForProduct(p, { precio: "$999" });
    expect(text).toBe("Afilador Pro a $999");
  });
});
