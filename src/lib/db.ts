import "server-only";
import { Pool, type QueryResultRow } from "pg";

/**
 * Pool de conexiones a Postgres (Railway). Singleton para no abrir una conexión
 * por request en desarrollo (el hot-reload re-evalúa los módulos).
 *
 * SSL: el proxy público de Railway (proxy.rlwy.net) exige TLS; la conexión
 * interna (cuando la app corre dentro de Railway) no lo necesita.
 */

const connectionString = process.env.DATABASE_URL;

const globalForPg = globalThis as unknown as { __adpilotPool?: Pool };

function makePool() {
  // El Postgres de Railway (imagen postgres-ssl) usa TLS tanto por el proxy
  // público como por la red interna. Solo desactivamos SSL para un Postgres local.
  const isLocal = !!connectionString && /(localhost|127\.0\.0\.1)/.test(connectionString);
  return new Pool({
    connectionString,
    ssl: connectionString && !isLocal ? { rejectUnauthorized: false } : undefined,
    max: 5,
  });
}

export const pool = globalForPg.__adpilotPool ?? makePool();
if (process.env.NODE_ENV !== "production") globalForPg.__adpilotPool = pool;

/** Ejecuta una query parametrizada (siempre usar $1, $2… para evitar inyección). */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  return pool.query<T>(text, params);
}
