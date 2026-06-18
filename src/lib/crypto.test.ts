import { describe, it, expect, beforeAll, vi } from "vitest";

// `server-only` lanza fuera de un entorno de servidor RSC; lo neutralizamos para testear.
vi.mock("server-only", () => ({}));

import { encrypt, decrypt } from "@/lib/crypto";

beforeAll(() => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});

describe("crypto (AES-256-GCM)", () => {
  it("cifra y descifra ida y vuelta", () => {
    const token = "EAAB-meta-long-lived-token-12345";
    const enc = encrypt(token);
    expect(enc).not.toContain(token); // no queda en claro
    expect(decrypt(enc)).toBe(token);
  });

  it("produce ciphertext distinto cada vez (IV aleatorio)", () => {
    expect(encrypt("hola")).not.toBe(encrypt("hola"));
  });

  it("detecta manipulación del ciphertext", () => {
    const enc = encrypt("secreto");
    const [iv, tag, data] = enc.split(".");
    const tampered = [iv, tag, Buffer.from("otracosa").toString("base64")].join(".");
    expect(() => decrypt(tampered)).toThrow();
  });

  it("rechaza formato inválido", () => {
    expect(() => decrypt("no-es-valido")).toThrow();
  });
});
