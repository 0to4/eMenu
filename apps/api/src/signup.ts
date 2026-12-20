import { randomUUID } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { getConnInfo } from '@hono/node-server/conninfo'
import { auth, createAuth } from './auth.js'
import { one } from './database.js'
import { limitWriteBody, requireJson } from './middleware.js'

/**
 * Public manager signup. Better Auth's own /api/auth/sign-up/email stays disabled: this route is
 * the only way in, so it controls validation, the internal email, and rate limiting.
 * The account is created through a signup-enabled Better Auth instance that is never mounted
 * on HTTP, then signed in through the normal instance so the browser gets a real session cookie.
 */
const signupAuth = createAuth(true)

export const signupRoutes = new Hono()

// Matches the username plugin's validator and its default 3–30 length.
const usernamePattern = /^[a-zA-Z0-9_.@-]+$/
const PASSWORD_MIN = 8
const PASSWORD_MAX = 128

// Simple fixed-window limiter per client address. In memory, so it resets on restart and is
// per process (on Vercel, per function instance, so it is a speed bump, not a hard limit).
// On Vercel the client address comes from x-real-ip, which Vercel's edge sets; locally from the socket.
const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 10
const attempts = new Map<string, { count: number; resetAt: number }>()
function tooManyAttempts(key: string, now = Date.now()): boolean {
  const entry = attempts.get(key)
  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return false
  }
  entry.count += 1
  return entry.count > MAX_ATTEMPTS
}

type SignupInput = { name: string; username: string; password: string }

export function validateSignup(input: unknown): { value: SignupInput; fields?: never } | { fields: Record<string, string>; value?: never } {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { fields: { body: 'Supply a JSON object.' } }
  const source = input as Record<string, unknown>
  const fields: Record<string, string> = Object.create(null)
  for (const key of Object.keys(source)) {
    if (!['name', 'username', 'password'].includes(key)) fields[key] = 'This property is not supported.'
  }
  const name = typeof source.name === 'string' ? source.name.trim() : ''
  if (name.length < 1 || name.length > 80) fields.name = 'Enter your name, 1–80 characters.'
  const username = typeof source.username === 'string' ? source.username.trim() : ''
  if (username.length < 3 || username.length > 30 || !usernamePattern.test(username)) {
    fields.username = 'Use 3–30 letters, digits, dots, hyphens, underscores, or @.'
  }
  // Passwords are not trimmed: spaces are allowed characters.
  const password = typeof source.password === 'string' ? source.password : ''
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    fields.password = `Use ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`
  } else if (password.toLowerCase() === username.toLowerCase()) {
    fields.password = 'Choose a password that is different from your username.'
  }
  return Object.keys(fields).length > 0 ? { fields } : { value: { name, username, password } }
}

const usernameTaken = (c: Context) => c.json({
  error: { code: 'USERNAME_TAKEN', message: 'That username is taken.', fields: { username: 'That username is taken. Try another.' } },
}, 409)

signupRoutes.onError((error, c) => {
  // Log the real cause server-side; the client only sees a generic message.
  console.error(`[api] ${c.req.method} ${c.req.path} failed:`, error)
  return c.json({
  error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
}, 500)
})

signupRoutes.post('/signup', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  // Signup sets a session cookie, so it must come from this site's own pages (no login CSRF).
  const origin = c.req.header('Origin')
  if (!origin || origin !== new URL(auth.options.baseURL as string).origin) {
    return c.json({ error: { code: 'INVALID_ORIGIN', message: 'Origin not allowed.' } }, 403)
  }
  const address = (process.env.VERCEL ? c.req.header('x-real-ip') : getConnInfo(c).remote.address) ?? 'unknown'
  if (tooManyAttempts(address)) {
    c.header('Retry-After', String(Math.ceil(WINDOW_MS / 1000)))
    return c.json({ error: { code: 'TOO_MANY_REQUESTS', message: 'Too many signup attempts. Try again later.' } }, 429)
  }
  await next()
}, requireJson, limitWriteBody, async (c) => {
  let input: unknown
  try { input = await c.req.json() } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400)
  }
  const result = validateSignup(input)
  if (result.fields) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: result.fields } }, 400)
  }
  const { name, username, password } = result.value
  // Better Auth stores usernames lowercased.
  if (await one('SELECT 1 FROM "user" WHERE username = $1', [username.toLowerCase()])) return usernameTaken(c)

  try {
    await signupAuth.api.signUpEmail({
      // Login is by username only; the email is an internal placeholder, as for CLI-provisioned managers.
      body: { name, username, password, email: `${randomUUID()}@manager.invalid` },
    })
  } catch (error) {
    // Two signups racing for the same username: the plugin's own check rejects the second.
    if (error instanceof Error && /USERNAME_IS_ALREADY_TAKEN|already taken/i.test(`${(error as { body?: { code?: string } }).body?.code ?? ''} ${error.message}`)) {
      return usernameTaken(c)
    }
    throw error
  }

  // Sign in through the HTTP instance so the session cookie is the normal one.
  const { headers } = await auth.api.signInUsername({ body: { username, password }, headers: c.req.raw.headers, returnHeaders: true })
  for (const cookie of headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true })
  const user = await one('SELECT id, username, name FROM "user" WHERE username = $1', [username.toLowerCase()])
  return c.json({ user }, 201)
})
