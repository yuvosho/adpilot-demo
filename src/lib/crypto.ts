import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Cifrado de tokens en reposo (SPEC §10 — no negociable).
 *
 * Los tokens de Meta y Google dan acceso a cuentas con plata real, así que se
 * guardan cifrados en la DB y nunca se envían al cliente. Usa AES-256-GCM, que
 * además de cifrar autentica (detecta manipulación).
 *
 * La clave viene de ENCRYPTION_KEY (32 bytes en base64). Generala con:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 *
 * `server-only` hace fallar el build si por error se importa desde el cliente.
 */

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // recomendado para GCM

function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("Falta ENCRYPTION_KEY en las variables de entorno.");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("ENCRYPTION_KEY debe ser de 32 bytes (base64). Regenerala.");
  }
  return key;
}

/** Cifra un texto plano. Devuelve "iv.authTag.ciphertext" en base64, listo para guardar. */
export function encrypt(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), encrypted.toString("base64")].join(".");
}

/** Descifra un valor producido por `encrypt`. Lanza si fue manipulado o la clave no coincide. */
export function decrypt(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Formato de token cifrado inválido.");
  }
  const decipher = createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
