import { readdirSync, readFileSync } from 'node:fs'
import { getMigrations } from 'better-auth/db/migration'
import { createAuth } from './auth.js'
import { createDirectPool, pool, transaction } from './database.js'

/**
 * Applies Better Auth's schema, then each migrations/postgres/NNN_*.sql once (tracked in
 * app_migrations), over the DIRECT connection: DDL and transactions need session state that the
 * pooler (PgBouncer, transaction mode) does not keep.
 */
const direct = createDirectPool()
try {
  const auth = await getMigrations(createAuth(false, direct).options)
  await auth.runMigrations()

  await direct.query('CREATE TABLE IF NOT EXISTS app_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())')
  const directory = new URL('../migrations/postgres/', import.meta.url)
  const files = readdirSync(directory).filter(name => /^\d{3}_.+\.sql$/.test(name)).sort()
  const applied = new Set((await direct.query<{ version: number }>('SELECT version FROM app_migrations')).rows.map(row => row.version))
  let count = 0
  for (const file of files) {
    const version = Number(file.slice(0, 3))
    if (applied.has(version)) continue
    const sql = readFileSync(new URL(file, directory), 'utf8')
    await transaction(async client => {
      await client.query(sql)
      await client.query('INSERT INTO app_migrations (version, name) VALUES ($1, $2)', [version, file])
    }, direct)
    console.log(`Applied ${file}`)
    count++
  }
  console.log(`Authentication schema up to date; ${count} app migration(s) applied, ${files.length - count} already applied.`)
} finally {
  await direct.end()
  await pool.end()
}
