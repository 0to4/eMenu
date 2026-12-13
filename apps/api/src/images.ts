import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'

const imagesDirectory = fileURLToPath(new URL('../images/', import.meta.url))
export const imageRoutes = new Hono()

imageRoutes.on(['GET', 'HEAD'], '/images/:filename', async (c, next) => {
  const filename = c.req.param('filename')
  // Hono decodes route parameters, including spaces. Never allow a decoded
  // separator to turn a filename into a path outside the public images folder.
  if (/[\/\\\0]/.test(filename) || filename.startsWith('.') || !/\.(jpe?g|png|webp|gif|avif)$/i.test(filename)) {
    return c.notFound()
  }
  c.header('X-Content-Type-Options', 'nosniff')
  return serveStatic({ path: join(imagesDirectory, filename) })(c, next)
})
