import { randomUUID } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { isCheckViolation, many, one } from './database.js'
import { limitWriteBody, requireJson, requireManager, requireShopPermission, requireUuidParam, shopIdBySlug, shopNotFound, type ManagerEnv, type ShopEnv } from './middleware.js'
import { memberRoutes } from './members.js'

export const menuRoutes = new Hono<ManagerEnv>()

type MenuInput = {
  name: string
  description: string | null
  priceMinor: number
  imageUrl: string | null
  isHalal: boolean
  isVegetarian: boolean
  isVegan: boolean
  spiceLevel: number
}

const flagFields = ['isHalal', 'isVegetarian', 'isVegan'] as const

// Quoted aliases: Postgres folds unquoted identifiers to lower case.
const itemColumns = `id, name, description, price_minor AS "priceMinor",
  image_url AS "imageUrl", is_halal AS "isHalal", is_vegetarian AS "isVegetarian",
  is_vegan AS "isVegan", spice_level AS "spiceLevel",
  created_at AS "createdAt", updated_at AS "updatedAt"`

const veganMessage = 'A vegan item must also be vegetarian.'
const isVeganCheckFailure = (error: unknown) => isCheckViolation(error, 'menu_items_vegan_requires_vegetarian')

type Validation<T> = { value: T; fields?: never } | { fields: Record<string, string>; value?: never }

function validateInput(input: unknown, mode: 'create'): Validation<MenuInput>
function validateInput(input: unknown, mode: 'patch'): Validation<Partial<MenuInput>>
function validateInput(input: unknown, mode: 'create' | 'patch'): Validation<Partial<MenuInput>> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { fields: { body: 'Supply a JSON object.' } }
  }

  const fields: Record<string, string> = Object.create(null)
  const value: Partial<MenuInput> = mode === 'create'
    ? { description: null, imageUrl: null, isHalal: false, isVegetarian: false, isVegan: false, spiceLevel: 0 }
    : {}
  const source = input as Record<string, unknown>
  const allowed = ['name', 'description', 'priceMinor', 'imageUrl', ...flagFields, 'spiceLevel']
  for (const key of Object.keys(source)) {
    if (!allowed.includes(key)) fields[key] = 'This property is not supported.'
  }
  if (mode === 'patch' && Object.keys(source).length === 0) {
    fields.body = 'Supply at least one menu field.'
  }

  if (mode === 'create' || Object.hasOwn(source, 'name')) {
    if (typeof source.name !== 'string' || source.name.trim().length < 1 || source.name.trim().length > 120) {
      fields.name = 'Enter a name between 1 and 120 characters.'
    } else {
      value.name = source.name.trim()
    }
  }
  if (mode === 'create' || Object.hasOwn(source, 'priceMinor')) {
    if (typeof source.priceMinor !== 'number' || !Number.isInteger(source.priceMinor)
      || source.priceMinor < 0 || source.priceMinor > 2147483647) {
      fields.priceMinor = 'Enter a whole-kyat price between 0 and 2,147,483,647.'
    } else {
      value.priceMinor = source.priceMinor
    }
  }
  if (Object.hasOwn(source, 'description')) {
    if (source.description !== null && typeof source.description !== 'string') {
      fields.description = 'Enter text or null.'
    } else {
      const description = source.description?.trim() || null
      if (description !== null && description.length > 2000) {
        fields.description = 'Use no more than 2,000 characters.'
      } else {
        value.description = description
      }
    }
  }
  if (Object.hasOwn(source, 'imageUrl')) {
    if (source.imageUrl !== null && typeof source.imageUrl !== 'string') {
      fields.imageUrl = 'Enter an HTTPS URL, a local /api/images/ path, or null.'
    } else {
      const imageUrl = source.imageUrl?.trim() || null
      if (imageUrl === null) {
        value.imageUrl = null
      } else if (imageUrl.startsWith('/api/images/')) {
        try {
          const filename = decodeURIComponent(imageUrl.slice('/api/images/'.length))
          if (imageUrl.length > 2048 || /[\/\\\0?#]/.test(filename) || filename.startsWith('.')
            || !/\.(jpe?g|png|webp|gif|avif)$/i.test(filename)) {
            throw new Error('Invalid local image path')
          }
          value.imageUrl = imageUrl
        } catch {
          fields.imageUrl = 'Use a local image path such as /api/images/images.jpeg.'
        }
      } else {
        try {
          const url = new URL(imageUrl)
          if (imageUrl.length > 2048 || !/^https:\/\//i.test(imageUrl)
            || url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
            fields.imageUrl = 'Use an HTTPS URL without credentials or a local /api/images/ path, up to 2,048 characters.'
          } else {
            value.imageUrl = imageUrl.replace(/^https:/i, 'https:')
          }
        } catch {
          fields.imageUrl = 'Use an HTTPS URL without credentials or a local /api/images/ path, up to 2,048 characters.'
        }
      }
    }
  }

  for (const flag of flagFields) {
    if (!Object.hasOwn(source, flag)) continue
    if (typeof source[flag] !== 'boolean') fields[flag] = 'Use true or false.'
    else value[flag] = source[flag]
  }
  if (Object.hasOwn(source, 'spiceLevel')) {
    if (typeof source.spiceLevel !== 'number' || !Number.isInteger(source.spiceLevel)
      || source.spiceLevel < 0 || source.spiceLevel > 3) {
      fields.spiceLevel = 'Use a whole number from 0 (not spicy) to 3 (hot).'
    } else {
      value.spiceLevel = source.spiceLevel
    }
  }
  // When both are in the request, report the conflict here. A PATCH that changes only one
  // of them is checked by the database against the stored value.
  if (value.isVegan === true && value.isVegetarian === false && !fields.isVegan) {
    fields.isVegan = veganMessage
  }

  return Object.keys(fields).length > 0 ? { fields } : { value }
}

const itemNotFound = { error: { code: 'NOT_FOUND', message: 'Menu item not found.' } } as const

async function readJson(c: Context): Promise<{ ok: true; input: unknown } | { ok: false; response: Response }> {
  try {
    return { ok: true, input: await c.req.json() }
  } catch {
    return { ok: false, response: c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400) }
  }
}

menuRoutes.onError((error, c) => {
  // Log the real cause server-side; the client only sees a generic message.
  console.error(`[api] ${c.req.method} ${c.req.path} failed:`, error)
  return c.json({
  error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
}, 500)
})

// ---- Public reads, by shop slug ----

menuRoutes.get('/shops/:slug/menu-items', async (c) => {
  c.header('Cache-Control', 'no-store')
  const shopId = await shopIdBySlug(c.req.param('slug'))
  if (!shopId) return c.json(shopNotFound, 404)
  const items = await many(`SELECT ${itemColumns} FROM menu_items WHERE shop_id = $1 ORDER BY created_at ASC, id ASC`, [shopId])
  return c.json({ items })
})

menuRoutes.get('/shops/:slug/menu-items/:id', requireUuidParam('id', 'item'), async (c) => {
  c.header('Cache-Control', 'no-store')
  const shopId = await shopIdBySlug(c.req.param('slug'))
  if (!shopId) return c.json(shopNotFound, 404)
  // An item from another shop is "not found" under this shop's URL.
  const item = await one(`SELECT ${itemColumns} FROM menu_items WHERE id = $1 AND shop_id = $2`, [c.req.param('id').toLowerCase(), shopId])
  if (!item) return c.json(itemNotFound, 404)
  return c.json({ item })
})

// ---- Manager routes: session + role in :shopId ----

const managerItems = new Hono<ShopEnv>()
managerItems.use('*', requireManager, requireUuidParam('shopId', 'shop'))

managerItems.get('/', requireShopPermission('shop.view'), async (c) => {
  const items = await many(`SELECT ${itemColumns} FROM menu_items WHERE shop_id = $1 ORDER BY created_at ASC, id ASC`, [c.get('membership').shopId])
  return c.json({ items })
})

managerItems.post('/', requireShopPermission('menu.write'), requireJson, limitWriteBody, async (c) => {
  const body = await readJson(c)
  if (!body.ok) return body.response
  const result = validateInput(body.input, 'create')
  if (result.fields) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: result.fields } }, 400)
  }
  const value = result.value
  const now = new Date().toISOString()
  const item = await one(`
    INSERT INTO menu_items (id, shop_id, name, description, price_minor, image_url,
      is_halal, is_vegetarian, is_vegan, spice_level, created_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
    RETURNING ${itemColumns}
  `, [randomUUID(), c.get('membership').shopId, value.name, value.description, value.priceMinor, value.imageUrl,
    value.isHalal, value.isVegetarian, value.isVegan, value.spiceLevel, now])
  return c.json({ item }, 201)
})

managerItems.patch('/:id', requireShopPermission('menu.write'), requireUuidParam('id', 'item'), requireJson, limitWriteBody, async (c) => {
  const body = await readJson(c)
  if (!body.ok) return body.response
  const result = validateInput(body.input, 'patch')
  if (result.fields) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: result.fields } }, 400)
  }
  const value = result.value
  const has = (key: keyof MenuInput) => Object.hasOwn(value, key)
  let item: unknown
  try {
    item = await one(`
      UPDATE menu_items SET
        name = CASE WHEN $1::boolean THEN $2 ELSE name END,
        description = CASE WHEN $3::boolean THEN $4 ELSE description END,
        price_minor = CASE WHEN $5::boolean THEN $6::integer ELSE price_minor END,
        image_url = CASE WHEN $7::boolean THEN $8 ELSE image_url END,
        is_halal = CASE WHEN $9::boolean THEN $10::boolean ELSE is_halal END,
        is_vegetarian = CASE WHEN $11::boolean THEN $12::boolean ELSE is_vegetarian END,
        is_vegan = CASE WHEN $13::boolean THEN $14::boolean ELSE is_vegan END,
        spice_level = CASE WHEN $15::boolean THEN $16::smallint ELSE spice_level END,
        updated_at = $17
      WHERE id = $18 AND shop_id = $19
      RETURNING ${itemColumns}
    `, [
      has('name'), value.name ?? null, has('description'), value.description ?? null,
      has('priceMinor'), value.priceMinor ?? null, has('imageUrl'), value.imageUrl ?? null,
      has('isHalal'), value.isHalal ?? null, has('isVegetarian'), value.isVegetarian ?? null,
      has('isVegan'), value.isVegan ?? null, has('spiceLevel'), value.spiceLevel ?? null,
      new Date().toISOString(), c.req.param('id').toLowerCase(), c.get('membership').shopId,
    ])
  } catch (error) {
    // e.g. PATCH { isVegetarian: false } on a stored vegan item.
    if (isVeganCheckFailure(error)) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: { isVegan: veganMessage } } }, 400)
    }
    throw error
  }
  if (!item) return c.json(itemNotFound, 404)
  return c.json({ item })
})

managerItems.delete('/:id', requireShopPermission('menu.write'), requireUuidParam('id', 'item'), limitWriteBody, async (c) => {
  const item = await one('DELETE FROM menu_items WHERE id = $1 AND shop_id = $2 RETURNING id', [c.req.param('id').toLowerCase(), c.get('membership').shopId])
  if (!item) return c.json(itemNotFound, 404)
  return c.body(null, 204)
})

menuRoutes.route('/manager/shops/:shopId/menu-items', managerItems)
menuRoutes.route('/manager/shops/:shopId/members', memberRoutes)
