import "server-only";
import { query } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { baseUrl } from "@/lib/auth";

/**
 * OAuth + lectura de la Graph API de Meta (Marketing API).
 * Flujo: el usuario autoriza con scope ads_management → guardamos el token de
 * usuario (long-lived, cifrado) y sincronizamos sus cuentas publicitarias.
 */

const V = process.env.META_API_VERSION ?? "v23.0";
const GRAPH = `https://graph.facebook.com/${V}`;

export const META_SCOPES = [
  "ads_management",
  "ads_read",
  "business_management",
  "pages_show_list",
  // Permite leer los videos de la página (para reproducirlos en la biblioteca).
  "pages_read_engagement",
];

export function metaRedirectUri(): string {
  return `${baseUrl()}/api/auth/callback/meta`;
}

export function metaAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID ?? "",
    redirect_uri: metaRedirectUri(),
    state,
    scope: META_SCOPES.join(","),
    response_type: "code",
  });
  return `https://www.facebook.com/${V}/dialog/oauth?${params.toString()}`;
}

/** Canjea el code por un token de corta duración. */
export async function exchangeCode(code: string): Promise<string> {
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID ?? "",
    client_secret: process.env.META_APP_SECRET ?? "",
    redirect_uri: metaRedirectUri(),
    code,
  });
  const res = await fetch(`${GRAPH}/oauth/access_token?${params.toString()}`);
  if (!res.ok) throw new Error(`token exchange: ${await res.text()}`);
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

/** Cambia el token corto por uno de larga duración (~60 días). */
export async function getLongLivedToken(shortToken: string): Promise<{ token: string; expiresIn?: number }> {
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: process.env.META_APP_ID ?? "",
    client_secret: process.env.META_APP_SECRET ?? "",
    fb_exchange_token: shortToken,
  });
  const res = await fetch(`${GRAPH}/oauth/access_token?${params.toString()}`);
  if (!res.ok) throw new Error(`long-lived: ${await res.text()}`);
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  return { token: data.access_token, expiresIn: data.expires_in };
}

export interface MetaMe {
  id: string;
  name: string;
}
export async function fetchMe(token: string): Promise<MetaMe> {
  const res = await fetch(`${GRAPH}/me?fields=id,name&access_token=${token}`);
  if (!res.ok) throw new Error(`me: ${await res.text()}`);
  return (await res.json()) as MetaMe;
}

export interface MetaAdAccount {
  account_id: string;
  id: string; // act_...
  name: string;
  currency: string;
  account_status: number;
}
export async function fetchAdAccounts(token: string): Promise<MetaAdAccount[]> {
  const res = await fetch(
    `${GRAPH}/me/adaccounts?fields=account_id,name,currency,account_status&limit=200&access_token=${token}`,
  );
  if (!res.ok) throw new Error(`adaccounts: ${await res.text()}`);
  const data = (await res.json()) as { data: MetaAdAccount[] };
  return data.data ?? [];
}

export interface MetaPage {
  id: string;
  name: string;
}
export async function fetchPages(token: string): Promise<MetaPage[]> {
  const res = await fetch(`${GRAPH}/me/accounts?fields=id,name&limit=200&access_token=${token}`);
  if (!res.ok) return []; // pages_show_list puede no estar; no es bloqueante
  const data = (await res.json()) as { data: MetaPage[] };
  return data.data ?? [];
}

/** Guarda el token de usuario de Meta (cifrado) en la tabla accounts. */
export async function storeMetaToken(
  userId: string,
  fbUserId: string,
  longToken: string,
  expiresIn?: number,
): Promise<void> {
  const enc = encrypt(longToken);
  const expiresAt = expiresIn ? Math.floor(Date.now() / 1000) + expiresIn : null;
  const existing = await query<{ id: string }>(
    `select id from accounts where provider='meta' and "providerAccountId"=$1 limit 1`,
    [fbUserId],
  );
  if (existing.rows[0]) {
    await query(`update accounts set access_token=$1, expires_at=$2 where id=$3`, [
      enc,
      expiresAt,
      existing.rows[0].id,
    ]);
  } else {
    await query(
      `insert into accounts ("userId", type, provider, "providerAccountId", access_token, expires_at, token_type)
       values ($1, 'oauth', 'meta', $2, $3, $4, 'bearer')`,
      [userId, fbUserId, enc, expiresAt],
    );
  }
}

/** Sincroniza las cuentas publicitarias del usuario a la tabla ad_accounts. */
export async function syncAdAccounts(userId: string, accounts: MetaAdAccount[]): Promise<number> {
  for (const a of accounts) {
    const metaId = a.id ?? `act_${a.account_id}`;
    const status = a.account_status === 1 ? "connected" : "disconnected";
    const existing = await query<{ id: string }>(
      `select id from ad_accounts where user_id=$1 and meta_account_id=$2 limit 1`,
      [userId, metaId],
    );
    if (existing.rows[0]) {
      await query(`update ad_accounts set name=$1, currency=$2, status=$3 where id=$4`, [
        a.name,
        a.currency,
        status,
        existing.rows[0].id,
      ]);
    } else {
      await query(
        `insert into ad_accounts (user_id, meta_account_id, name, currency, status)
         values ($1, $2, $3, $4, $5)`,
        [userId, metaId, a.name, a.currency, status],
      );
    }
  }
  return accounts.length;
}
