import type { MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { auth } from './auth.js'
import { database } from './database.js'

export type ManagerEnv = { Variables: { userId: string } }

/** Live Better Auth session plus trusted Origin. Stores the user ID for ownership checks. */
export const requireManager: MiddlewareHandler<ManagerEnv> = async (c, next) => {
  c.header('Cache-Control', 'no-store')
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) {
    return c.json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to continue.' } }, 401)
  }
  const origin = c.req.header('Origin')
  if (origin && origin !== new URL(auth.options.baseURL as string).origin) {
    return c.json({ error: { code: 'INVALID_ORIGIN', message: 'Origin not allowed.' } }, 403)
  }
  c.set('userId', session.user.id)
  await next()
}

export const requireJson: MiddlewareHandler = async (c, next) => {
  const contentType = c.req.header('Content-Type') ?? ''
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(contentType)) {
    return c.json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Use application/json with UTF-8 encoding.' } }, 415)
  }
  await next()
}

export const limitWriteBody = bodyLimit({
  maxSize: 32 * 1024,
  onError: (c) => c.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 32 KiB.' } }, 413),
})

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (value: string | undefined) => uuidPattern.test(value ?? '')

/** Rejects a non-UUID `:param` with 400 before any database work. */
export function requireUuidParam(param: string, label: string): MiddlewareHandler {
  return async (c, next) => {
    if (!isUuid(c.req.param(param))) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: `Supply a valid ${label} UUID.` } }, 400)
    }
    await next()
  }
}

export const shopNotFound = { error: { code: 'NOT_FOUND', message: 'Shop not found.' } } as const

/**
 * The shop only if this user owns it. Another owner's shop gets the same 404 as a missing
 * one, so the API never confirms that someone else's shop ID exists.
 */
export function ownedShopId(shopId: string, userId: string): string | null {
  const row = database.prepare('SELECT id FROM shop WHERE id = ? AND owner_id = ?').get(shopId.toLowerCase(), userId) as { id: string } | undefined
  return row?.id ?? null
}

/** Public lookup by slug. */
export function shopIdBySlug(slug: string): string | null {
  const row = database.prepare('SELECT id FROM shop WHERE slug = ?').get(slug) as { id: string } | undefined
  return row?.id ?? null
}
