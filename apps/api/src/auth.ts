import { betterAuth } from 'better-auth'
import { username } from 'better-auth/plugins'
import type pg from 'pg'
import { pool } from './database.js'

const secret = process.env.BETTER_AUTH_SECRET
if (!secret || secret.length < 32) {
  throw new Error('Set BETTER_AUTH_SECRET to a random secret of at least 32 characters in apps/api/.env.')
}
const baseURL = process.env.BETTER_AUTH_URL ?? 'http://127.0.0.1:5173'
if (process.env.NODE_ENV === 'production' && !baseURL.startsWith('https://')) {
  throw new Error('BETTER_AUTH_URL must use HTTPS in production.')
}

// Provisioning enables signup only on a separate instance that is never mounted on HTTP.
// The HTTP server always uses the default (registration disabled).
// Better Auth stores users and sessions in Neon Postgres; it treats a pg Pool as a Postgres dialect.
// `database` lets migrations pass the direct (unpooled) connection.
export function createAuth(forProvisioning = false, database: pg.Pool = pool) {
  return betterAuth({
    database,
    secret,
    baseURL,
    trustedOrigins: [new URL(baseURL).origin],
    emailAndPassword: { enabled: true, disableSignUp: !forProvisioning, autoSignIn: false },
    plugins: [username({ usernameValidator: (value) => /^[a-zA-Z0-9_.@-]+$/.test(value) })],
  })
}
export const auth = createAuth()
