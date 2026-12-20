import pg from 'pg'
import { attachDatabasePool } from '@vercel/functions'

/**
 * Neon Lakebase Postgres through node-postgres. The API is a long-running Node server, so it keeps
 * one pool for the process (Neon's guidance for long-lived servers; the serverless driver is for
 * edge/serverless runtimes). App traffic uses the pooled URL (PgBouncer, `-pooler` host);
 * migrations use DATABASE_URL_UNPOOLED because the pooler drops session state.
 */
const { Pool, types } = pg

// count(*) is bigint; our counts are small, so return JavaScript numbers instead of strings.
types.setTypeParser(types.builtins.INT8, (value) => Number(value))

function requireUrl(name: 'DATABASE_URL' | 'DATABASE_URL_UNPOOLED'): string {
  const url = process.env[name]
  if (!url) throw new Error(`Set ${name}. Run \`neon env pull\` in the repo root to write it into .env.local.`)
  // Neon's URLs say sslmode=require, which pg 8 already treats as verify-full (certificate and
  // host checked). pg 9 will weaken `require` to libpq's meaning, so pin the strict mode now.
  return url.replace(/([?&])sslmode=(prefer|require|verify-ca)\b/, '$1sslmode=verify-full')
}

// Connections can be cut by the network or the Neon proxy (e.g. when the compute scales to zero).
// Keep-alive stops routers dropping quiet sockets; short idle and max lifetimes recycle them before
// they go stale.
const poolOptions = { keepAlive: true, keepAliveInitialDelayMillis: 10_000, idleTimeoutMillis: 10_000, maxLifetimeSeconds: 120 }

/**
 * pg emits 'error' on a client whose socket dies. The pool only listens while a client is idle,
 * and Better Auth (Kysely) checks clients out without a listener, so one dropped connection
 * would crash the process. Listen on every client and on the pool; the failed query still
 * rejects and is handled by the route.
 */
function guard<T extends pg.Pool>(target: T, label: string): T {
  target.on('error', error => console.error(`[db] idle ${label} connection error:`, error.message))
  target.on('connect', client => client.on('error', error => console.error(`[db] ${label} connection error:`, error.message)))
  return target
}

export const pool = guard(new Pool({ connectionString: requireUrl('DATABASE_URL'), max: 10, ...poolOptions }), 'pooled')
// On Vercel (Fluid compute) the instance is reused between requests and suspended when idle;
// this lets Vercel release idle pool clients first, so connections do not leak. No-op elsewhere.
if (process.env.VERCEL) attachDatabasePool(pool)

/** A short-lived direct connection pool for migrations and other session-level work. */
export function createDirectPool() {
  return guard(new Pool({ connectionString: requireUrl('DATABASE_URL_UNPOOLED'), max: 1, ...poolOptions }), 'direct')
}

const isConnectionDrop = (error: unknown) => error instanceof Error
  && /Connection terminated|ECONNRESET|EPIPE|connection timeout|Client has encountered a connection error/i.test(error.message)

/**
 * Run a query; if it is read-only and the connection had just died, retry once on a fresh one.
 * Writes are never retried: the write may have been applied before the connection dropped.
 */
async function run(db: Queryable, sql: string, params: unknown[]) {
  try {
    return await db.query(sql, params)
  } catch (error) {
    if (db === pool && isConnectionDrop(error) && /^\s*(SELECT|WITH)\b/i.test(sql) && !/\b(INSERT|UPDATE|DELETE)\b/i.test(sql)) {
      console.error('[db] read hit a dropped connection; retrying once')
      return await db.query(sql, params)
    }
    throw error
  }
}

type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>

export async function many<T>(sql: string, params: unknown[] = [], db: Queryable = pool): Promise<T[]> {
  return (await run(db, sql, params)).rows as T[]
}

export async function one<T>(sql: string, params: unknown[] = [], db: Queryable = pool): Promise<T | null> {
  return ((await run(db, sql, params)).rows[0] as T | undefined) ?? null
}

/** Run `fn` inside BEGIN/COMMIT on one connection; ROLLBACK on any error. */
export async function transaction<T>(fn: (client: pg.PoolClient) => Promise<T>, db: pg.Pool = pool): Promise<T> {
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/** Postgres error helpers (SQLSTATE codes, constraint names set in the schema). */
export const pgError = (error: unknown): { code?: string; constraint?: string; message?: string } =>
  (error && typeof error === 'object' ? error : {}) as { code?: string; constraint?: string; message?: string }
export const isUniqueViolation = (error: unknown, constraint: string) => pgError(error).code === '23505' && pgError(error).constraint === constraint
export const isCheckViolation = (error: unknown, constraint: string) => pgError(error).code === '23514' && pgError(error).constraint === constraint
export const isLastOwnerError = (error: unknown) => pgError(error).code === 'P0001' && /at least one OWNER/.test(pgError(error).message ?? '')
