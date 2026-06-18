import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import { query } from "@/lib/db";
import { encrypt } from "@/lib/crypto";

/**
 * Autenticación propia (OAuth Authorization Code con Google) sobre las tablas
 * users/accounts/sessions. Sin frameworks: route handlers + cookie de sesión
 * httpOnly. Así no dependemos de que next-auth soporte esta versión de Next.
 */

export const SESSION_COOKIE = "adpilot_session";
export const OAUTH_STATE_COOKIE = "adpilot_oauth_state";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

export function baseUrl(): string {
  return process.env.AUTH_URL ?? process.env.APP_URL ?? "http://localhost:3017";
}

export function googleRedirectUri(): string {
  return `${baseUrl()}/api/auth/callback/google`;
}

function token(): string {
  return randomBytes(32).toString("base64url");
}

/** Lee la sesión actual desde la cookie. Devuelve el usuario o null. */
export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const sessionToken = store.get(SESSION_COOKIE)?.value;
  if (!sessionToken) return null;

  const { rows } = await query<SessionUser>(
    `select u.id, u.name, u.email, u.image
       from sessions s
       join users u on u.id = s."userId"
      where s."sessionToken" = $1 and s.expires > now()
      limit 1`,
    [sessionToken],
  );
  return rows[0] ?? null;
}

/** Exige sesión: si no hay, redirige a /login. Devuelve el usuario. */
export async function requireSession(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect("/login");
  return user;
}

/** Crea una sesión para el usuario y setea la cookie. Solo desde route handler / action. */
export async function createSessionForUser(userId: string): Promise<void> {
  const sessionToken = token();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await query(
    `insert into sessions ("userId", expires, "sessionToken") values ($1, $2, $3)`,
    [userId, expires.toISOString(), sessionToken],
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

/** Cierra la sesión: borra la fila y la cookie. */
export async function signOut(): Promise<void> {
  const store = await cookies();
  const sessionToken = store.get(SESSION_COOKIE)?.value;
  if (sessionToken) {
    await query(`delete from sessions where "sessionToken" = $1`, [sessionToken]);
  }
  store.delete(SESSION_COOKIE);
}

export interface GoogleProfile {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}
export interface GoogleTokens {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

/**
 * Crea o actualiza el usuario y su cuenta de Google (con tokens cifrados para Drive).
 * Devuelve el id del usuario.
 */
export async function upsertGoogleUser(
  profile: GoogleProfile,
  tokens: GoogleTokens,
): Promise<string> {
  // Usuario (por email).
  const existing = await query<{ id: string }>(`select id from users where email = $1 limit 1`, [
    profile.email,
  ]);
  let userId: string;
  if (existing.rows[0]) {
    userId = existing.rows[0].id;
    await query(`update users set name = $1, image = $2 where id = $3`, [
      profile.name ?? null,
      profile.picture ?? null,
      userId,
    ]);
  } else {
    const inserted = await query<{ id: string }>(
      `insert into users (name, email, image, "emailVerified")
       values ($1, $2, $3, now()) returning id`,
      [profile.name ?? null, profile.email, profile.picture ?? null],
    );
    userId = inserted.rows[0].id;
  }

  // Cuenta de Google (tokens cifrados). Upsert manual por (provider, providerAccountId).
  const expiresAt = tokens.expires_in ? Math.floor(Date.now() / 1000) + tokens.expires_in : null;
  const accessEnc = encrypt(tokens.access_token);
  const refreshEnc = tokens.refresh_token ? encrypt(tokens.refresh_token) : null;

  const acc = await query<{ id: string }>(
    `select id from accounts where provider = 'google' and "providerAccountId" = $1 limit 1`,
    [profile.sub],
  );
  if (acc.rows[0]) {
    await query(
      `update accounts set access_token = $1, refresh_token = coalesce($2, refresh_token),
              expires_at = $3, scope = $4 where id = $5`,
      [accessEnc, refreshEnc, expiresAt, tokens.scope ?? null, acc.rows[0].id],
    );
  } else {
    await query(
      `insert into accounts ("userId", type, provider, "providerAccountId",
              access_token, refresh_token, expires_at, scope, token_type)
       values ($1, 'oauth', 'google', $2, $3, $4, $5, $6, $7)`,
      [userId, profile.sub, accessEnc, refreshEnc, expiresAt, tokens.scope ?? null, tokens.token_type ?? "Bearer"],
    );
  }

  return userId;
}
