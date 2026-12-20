import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { database } from './database.js'
import { limitWriteBody, requireJson, requireManager, requireShopPermission, requireUuidParam, shopNotFound, type ShopEnv } from './middleware.js'

export const shopRoutes = new Hono<ShopEnv>()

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

type ShopPatch = Partial<Omit<ShopInput, 'slug'>>
const editable = ['name', 'phone', 'addressLine', 'township', 'region'] as const

/** PATCH: any nonempty subset of the editable fields. The slug is fixed: it is printed in QR codes. */
export function validateShopPatch(input: unknown): { value: ShopPatch; fields?: never } | { fields: Record<string, string>; value?: never } {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { fields: { body: 'Supply a JSON object.' } }
  const source = input as Record<string, unknown>
  const fields: Record<string, string> = Object.create(null)
  for (const key of Object.keys(source)) {
    if (key === 'slug') fields.slug = 'The web address cannot be changed; it is printed in QR codes.'
    else if (!(editable as readonly string[]).includes(key)) fields[key] = 'This property is not supported.'
  }
  if (Object.keys(source).length === 0) fields.body = 'Supply at least one shop field.'
  const value: ShopPatch = {}
  if (Object.hasOwn(source, 'name')) {
    const name = typeof source.name === 'string' ? source.name.trim() : ''
    if (name.length < 1 || name.length > 120) fields.name = 'Enter a shop name between 1 and 120 characters.'
    else value.name = name
  }
  if (Object.hasOwn(source, 'phone')) {
    const phone = optionalText(source, 'phone', 16, fields)
    if (phone !== null && !fields.phone && !phonePattern.test(phone)) fields.phone = 'Use international format, e.g. +959123456789.'
    else if (!fields.phone) value.phone = phone
  }
  // Blank text or null clears an optional field.
  if (Object.hasOwn(source, 'addressLine')) { const v = optionalText(source, 'addressLine', 300, fields); if (!fields.addressLine) value.addressLine = v }
  if (Object.hasOwn(source, 'township')) { const v = optionalText(source, 'township', 80, fields); if (!fields.township) value.township = v }
  if (Object.hasOwn(source, 'region')) { const v = optionalText(source, 'region', 80, fields); if (!fields.region) value.region = v }
  return Object.keys(fields).length > 0 ? { fields } : { value }
}

const publicColumns = `slug, name, phone, address_line AS addressLine, township, region`
// One member's view of a shop: its fields plus their role and the live item count.
const managerSelect = `SELECT shop.id, shop.slug, shop.name, shop.phone, shop.address_line AS addressLine,
    shop.township, shop.region, shop.created_at AS createdAt, shop.updated_at AS updatedAt,
    shop_member.role,
    (SELECT count(*) FROM menu_items WHERE menu_items.shop_id = shop.id) AS itemCount
  FROM shop JOIN shop_member ON shop_member.shop_id = shop.id`

shopRoutes.onError((_error, c) => c.json({
  error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
}, 500))

// ---- Public ----

shopRoutes.get('/shops', (c) => {
  c.header('Cache-Control', 'no-store')
  // The directory also shows how many items each menu has.
  const shops = database.prepare(`SELECT ${publicColumns},
      (SELECT count(*) FROM menu_items WHERE menu_items.shop_id = shop.id) AS itemCount
    FROM shop ORDER BY name COLLATE NOCASE ASC, slug ASC`).all()
  return c.json({ shops })
})

shopRoutes.get('/shops/:slug', (c) => {
  c.header('Cache-Control', 'no-store')
  const shop = database.prepare(`SELECT ${publicColumns} FROM shop WHERE slug = ?`).get(c.req.param('slug'))
  if (!shop) return c.json(shopNotFound, 404)
  return c.json({ shop })
})

// ---- Manager: only shops the signed-in user is a member of ----

shopRoutes.get('/manager/shops', requireManager, (c) => {
  const shops = database.prepare(`${managerSelect} WHERE shop_member.user_id = ? ORDER BY shop.created_at ASC, shop.id ASC`)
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
  const id = randomUUID()
  try {
    // The shop and its first OWNER are written together, so a shop never exists without an owner.
    database.exec('BEGIN IMMEDIATE')
    try {
      database.prepare(`
        INSERT INTO shop (id, slug, name, phone, address_line, township, region, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, value.slug, value.name, value.phone, value.addressLine, value.township, value.region, now, now)
      database.prepare("INSERT INTO shop_member (shop_id, user_id, role, created_at) VALUES (?, ?, 'OWNER', ?)").run(id, c.get('userId'), now)
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
    const shop = database.prepare(`${managerSelect} WHERE shop.id = ? AND shop_member.user_id = ?`).get(id, c.get('userId'))
    return c.json({ shop }, 201)
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: shop\.slug/.test(error.message)) {
      return c.json({ error: { code: 'SLUG_TAKEN', message: 'That web address is already used.', fields: { slug: 'Another shop already uses this address. Choose a different one.' } } }, 409)
    }
    throw error
  }
})

// Shop info: OWNER only (permission shop.edit). Managers can read it through GET /manager/shops.
shopRoutes.patch('/manager/shops/:shopId', requireManager, requireUuidParam('shopId', 'shop'), requireShopPermission('shop.edit'), requireJson, limitWriteBody, async (c) => {
  let input: unknown
  try { input = await c.req.json() } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400)
  }
  const result = validateShopPatch(input)
  if (result.fields) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: result.fields } }, 400)
  }
  const value = result.value
  const has = (key: keyof ShopPatch) => Number(Object.hasOwn(value, key))
  const shopId = c.get('membership').shopId
  database.prepare(`
    UPDATE shop SET
      name = CASE WHEN ? THEN ? ELSE name END,
      phone = CASE WHEN ? THEN ? ELSE phone END,
      address_line = CASE WHEN ? THEN ? ELSE address_line END,
      township = CASE WHEN ? THEN ? ELSE township END,
      region = CASE WHEN ? THEN ? ELSE region END,
      updated_at = ?
    WHERE id = ?
  `).run(
    has('name'), value.name ?? null, has('phone'), value.phone ?? null, has('addressLine'), value.addressLine ?? null,
    has('township'), value.township ?? null, has('region'), value.region ?? null, new Date().toISOString(), shopId,
  )
  const shop = database.prepare(`${managerSelect} WHERE shop.id = ? AND shop_member.user_id = ?`).get(shopId, c.get('userId'))
  return c.json({ shop })
})
