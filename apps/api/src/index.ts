import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { auth } from './auth.js'
import { menuRoutes } from './menu.js'
import { imageRoutes } from './images.js'
import { shopRoutes } from './shops.js'
import { signupRoutes } from './signup.js'
import { mediaRoutes } from './media.js'

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}

const app = new Hono()
app.get('/api/health', (c) => c.json({ status: 'ok', service: 'emenu-api' }))
app.use('/api/auth/*', async (c, next) => {
  const origin = c.req.header('Origin')
  if (c.req.method !== 'GET' && origin && origin !== new URL(auth.options.baseURL as string).origin) {
    return c.json({ error: { code: 'INVALID_ORIGIN', message: 'Origin not allowed.' } }, 403)
  }
  await next()
})
app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))
app.get('/api/manager', async (c) => {
  c.header('Cache-Control', 'no-store')
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) {
    return c.json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to continue.' } }, 401)
  }
  return c.json({ user: { id: session.user.id, username: session.user.username, name: session.user.name } })
})
app.route('/api', signupRoutes)
app.route('/api', shopRoutes)
app.route('/api', menuRoutes)
app.route('/api', imageRoutes)
app.route('/api', mediaRoutes)
app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } }, 404))

const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, (info) => {
  console.log(`eMenu API listening on http://127.0.0.1:${info.port}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close((error) => process.exit(error ? 1 : 0))
    setTimeout(() => process.exit(1), 5000).unref()
  })
}
