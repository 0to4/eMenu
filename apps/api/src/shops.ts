import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { database } from './database.js'
import { limitWriteBody, requireJson, requireManager, shopNotFound, type ManagerEnv } from './middleware.js'

export const shopRoutes = new Hono<ManagerEnv>()

type ShopInput = {
  name: string
  slug: string
  phone: string | null
  addressLine: string | null
  township: string | null
  region: string | null
}

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const phonePattern = /^\+[1-9][0-9]{6,14}$/

function optionalText(source: Record<string, unknown>, key: string, max: number, fields: Record<string, string>): string | null {
  const raw = source[key]
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'string') { fields[key] = 'Enter text or null.'; return null }
  const value = raw.trim()
  if (!value) return null
  if (value.length > max) fields[key] = `Use no more than ${max} characters.`
  return value
}

export function validateShop(input: unknown): { value: ShopInput; fields?: never } | { fields: Record<string, string>; value?: never } {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { fields: { body: 'Supply a JSON object.' } }
  const source = input as Record<string, unknown>
  const fields: Record<string, string> = Object.create(null)
  const allowed = ['name', 'slug', 'phone', 'addressLine', 'township', 'region']
  for (const key of Object.keys(source)) if (!allowed.includes(key)) fields[key] = 'This property is not supported.'

  const name = typeof source.name === 'string' ? source.name.trim() : ''
  if (name.length < 1 || name.length > 120) fields.name = 'Enter a shop name between 1 and 120 characters.'
  const slug = typeof source.slug === 'string' ? source.slug.trim() : ''
  if (slug.length < 3 || slug.length > 60 || !slugPattern.test(slug)) {
    fields.slug = 'Use 3–60 lowercase letters, digits, and single hyphens, e.g. golden-bowl.'
  }
  const phone = optionalText(source, 'phone', 16, fields)
  if (phone !== null && !fields.phone && !phonePattern.test(phone)) fields.phone = 'Use international format, e.g. +959123456789.'
  const addressLine = optionalText(source, 'addressLine', 300, fields)
  const township = optionalText(source, 'township', 80, fields)
  const region = optionalText(source, 'region', 80, fields)

  return Object.keys(fields).length > 0 ? { fields } : { value: { name, slug, phone, addressLine, township, region } }
}

const publicColumns = `slug, name, phone, address_line AS addressLine, township, region`
const managerColumns = `id, ${publicColumns}, created_at AS createdAt, updated_at AS updatedAt,
  (SELECT count(*) FROM menu_items WHERE menu_items.shop_id = shop.id) AS itemCount`

shopRoutes.onError((_error, c) => c.json({
  error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
}, 500))

// ---- Public ----

shopRoutes.get('/shops', (c) => {
  c.header('Cache-Control', 'no-store')
  const shops = database.prepare(`SELECT ${publicColumns} FROM shop ORDER BY name COLLATE NOCASE ASC, slug ASC`).all()
  return c.json({ shops })
})

shopRoutes.get('/shops/:slug', (c) => {
  c.header('Cache-Control', 'no-store')
  const shop = database.prepare(`SELECT ${publicColumns} FROM shop WHERE slug = ?`).get(c.req.param('slug'))
  if (!shop) return c.json(shopNotFound, 404)
  return c.json({ shop })
})

// ---- Manager: only the signed-in user's own shops ----

shopRoutes.get('/manager/shops', requireManager, (c) => {
  const shops = database.prepare(`SELECT ${managerColumns} FROM shop WHERE owner_id = ? ORDER BY created_at ASC, id ASC`)
    .all(c.get('userId'))
  return c.json({ shops })
})

shopRoutes.post('/manager/shops', requireManager, requireJson, limitWriteBody, async (c) => {
  let input: unknown
  try { input = await c.req.json() } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400)
  }
  const result = validateShop(input)
  if (result.fields) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: result.fields } }, 400)
  }
  const value = result.value
  const now = new Date().toISOString()
  try {
    const shop = database.prepare(`
      INSERT INTO shop (id, owner_id, slug, name, phone, address_line, township, region, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING ${managerColumns}
    `).get(randomUUID(), c.get('userId'), value.slug, value.name, value.phone, value.addressLine, value.township, value.region, now, now)
    return c.json({ shop }, 201)
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: shop\.slug/.test(error.message)) {
      return c.json({ error: { code: 'SLUG_TAKEN', message: 'That web address is already used.', fields: { slug: 'Another shop already uses this address. Choose a different one.' } } }, 409)
    }
    throw error
  }
})
