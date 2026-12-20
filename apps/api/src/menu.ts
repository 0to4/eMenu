import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Hono, type Context } from 'hono'
import { database } from './database.js'
import { limitWriteBody, requireJson, requireManager, requireShopPermission, requireUuidParam, shopIdBySlug, shopNotFound, type ManagerEnv, type ShopEnv } from './middleware.js'
import { demoShop, sampleItemId, sampleItems } from './sample-menu.js'
import { memberRoutes } from './members.js'

export function migrateMenu() {
  const migration = readFileSync(new URL('../migrations/001_menu_items.sql', import.meta.url), 'utf8')
  database.exec(migration)
  database.exec('CREATE TABLE IF NOT EXISTS menu_migrations (version INTEGER PRIMARY KEY)')
  const applied = (version: number) => !!database.prepare('SELECT version FROM menu_migrations WHERE version = ?').get(version)
  // Migration 5 rebuilds `shop`. With foreign keys ON, DROP TABLE shop would cascade-delete every
  // menu item, so they are switched off for that run (SQLite's documented table-rebuild procedure;
  // the pragma only takes effect outside a transaction) and checked before COMMIT.
  const rebuildsShop = !applied(5)
  if (rebuildsShop) database.exec('PRAGMA foreign_keys = OFF')
  database.exec('BEGIN IMMEDIATE')
  try {
    if (!database.prepare('SELECT version FROM menu_migrations WHERE version = 2').get()) {
      database.exec(readFileSync(new URL('../migrations/002_local_images.sql', import.meta.url), 'utf8'))
      database.prepare('INSERT INTO menu_migrations (version) VALUES (?)').run(2)
    }
    if (!database.prepare('SELECT version FROM menu_migrations WHERE version = 3').get()) {
      database.exec(readFileSync(new URL('../migrations/003_dietary.sql', import.meta.url), 'utf8'))
      // Give the sample rows their sample dietary values once. Rows whose name a manager has
      // changed are left unmarked, because the values describe the original dish.
      const update = database.prepare(`
        UPDATE menu_items SET is_vegetarian = ?, is_vegan = ?, spice_level = ?
        WHERE id = ? AND name = ?
      `)
      for (const [index, item] of sampleItems.entries()) {
        update.run(Number(item.vegetarian ?? false), Number(item.vegan ?? false), item.spice, sampleItemId(index), item.name)
      }
      database.prepare('INSERT INTO menu_migrations (version) VALUES (?)').run(3)
    }
    if (!database.prepare('SELECT version FROM menu_migrations WHERE version = 4').get()) {
      database.exec(readFileSync(new URL('../migrations/004_shops.sql', import.meta.url), 'utf8'))
      // Existing items move into one default shop, owned by the first provisioned manager.
      const { count } = database.prepare('SELECT count(*) AS count FROM menu_items').get() as { count: number }
      if (count > 0) {
        const owner = firstManagerId()
        if (!owner) {
          throw new Error('Existing menu items need a shop owner. Provision a manager first (pnpm --filter @emenu/api manager:create), then rerun db:migrate.')
        }
        // Frozen copy of the v4 insert: later migrations change the shop table.
        const now = new Date().toISOString()
        database.prepare('INSERT INTO shop (id, owner_id, slug, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
          .run(demoShop.id, owner, demoShop.slug, demoShop.name, now, now)
      }
      database.prepare(`
        INSERT INTO menu_items_next (id, shop_id, name, description, price_minor, image_url,
          is_halal, is_vegetarian, is_vegan, spice_level, created_at, updated_at)
        SELECT id, ?, name, description, price_minor, image_url,
          is_halal, is_vegetarian, is_vegan, spice_level, created_at, updated_at
        FROM menu_items
      `).run(demoShop.id)
      database.exec(`
        DROP TABLE menu_items;
        ALTER TABLE menu_items_next RENAME TO menu_items;
        CREATE INDEX menu_items_shop_order ON menu_items (shop_id, created_at, id);
      `)
      database.prepare('INSERT INTO menu_migrations (version) VALUES (?)').run(4)
    }
    if (!applied(5)) {
      database.exec(readFileSync(new URL('../migrations/005_shop_members.sql', import.meta.url), 'utf8'))
      database.prepare('INSERT INTO menu_migrations (version) VALUES (?)').run(5)
    }
    if (rebuildsShop) {
      const broken = database.prepare('PRAGMA foreign_key_check').all()
      if (broken.length > 0) throw new Error(`Migration left ${broken.length} broken foreign key reference(s); rolled back.`)
    }
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  } finally {
    if (rebuildsShop) database.exec('PRAGMA foreign_keys = ON')
  }
}

/** Oldest Better Auth user, or null when none exists (or the auth tables are not created yet). */
export function firstManagerId(): string | null {
  const table = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'user'").get()
  if (!table) return null
  const row = database.prepare('SELECT id FROM user ORDER BY createdAt ASC, id ASC LIMIT 1').get() as { id: string } | undefined
  return row?.id ?? null
}

/** Creates the demo shop with `ownerId` as its OWNER if it is missing. Call inside a transaction. */
export function insertDemoShop(ownerId: string): boolean {
  const now = new Date().toISOString()
  const result = database.prepare(`
    INSERT INTO shop (id, slug, name, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT DO NOTHING
  `).run(demoShop.id, demoShop.slug, demoShop.name, now, now)
  if (Number(result.changes) === 0) return false
  database.prepare("INSERT INTO shop_member (shop_id, user_id, role, created_at) VALUES (?, ?, 'OWNER', ?)").run(demoShop.id, ownerId, now)
  return true
}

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

// SQLite stores flags as 0/1; the API speaks JSON booleans.
const itemColumns = `id, name, description, price_minor AS priceMinor,
  image_url AS imageUrl, is_halal AS isHalal, is_vegetarian AS isVegetarian,
  is_vegan AS isVegan, spice_level AS spiceLevel,
  created_at AS createdAt, updated_at AS updatedAt`

type ItemRow = Record<string, unknown> & { isHalal: number; isVegetarian: number; isVegan: number }
function toItem(row: unknown) {
  const item = row as ItemRow
  return { ...item, isHalal: item.isHalal === 1, isVegetarian: item.isVegetarian === 1, isVegan: item.isVegan === 1 }
}

const veganMessage = 'A vegan item must also be vegetarian.'
function isVeganCheckFailure(error: unknown) {
  return error instanceof Error && /CHECK constraint failed: is_vegan/.test(error.message)
}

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

menuRoutes.onError((_error, c) => c.json({
  error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
}, 500))

// ---- Public reads, by shop slug ----

menuRoutes.get('/shops/:slug/menu-items', (c) => {
  c.header('Cache-Control', 'no-store')
  const shopId = shopIdBySlug(c.req.param('slug'))
  if (!shopId) return c.json(shopNotFound, 404)
  const items = database.prepare(`
    SELECT ${itemColumns} FROM menu_items
    WHERE shop_id = ?
    ORDER BY created_at ASC, id ASC
  `).all(shopId).map(toItem)
  return c.json({ items })
})

menuRoutes.get('/shops/:slug/menu-items/:id', requireUuidParam('id', 'item'), (c) => {
  c.header('Cache-Control', 'no-store')
  const shopId = shopIdBySlug(c.req.param('slug'))
  if (!shopId) return c.json(shopNotFound, 404)
  // An item from another shop is "not found" under this shop's URL.
  const item = database.prepare(`SELECT ${itemColumns} FROM menu_items WHERE id = ? AND shop_id = ?`)
    .get(c.req.param('id').toLowerCase(), shopId)
  if (!item) return c.json(itemNotFound, 404)
  return c.json({ item: toItem(item) })
})

// ---- Manager routes: session + ownership of :shopId ----

const managerItems = new Hono<ShopEnv>()
managerItems.use('*', requireManager, requireUuidParam('shopId', 'shop'))

managerItems.get('/', requireShopPermission('shop.view'), (c) => {
  const items = database.prepare(`
    SELECT ${itemColumns} FROM menu_items
    WHERE shop_id = ?
    ORDER BY created_at ASC, id ASC
  `).all(c.req.param('shopId')!.toLowerCase()).map(toItem)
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
  const item = database.prepare(`
    INSERT INTO menu_items (id, shop_id, name, description, price_minor, image_url,
      is_halal, is_vegetarian, is_vegan, spice_level, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING ${itemColumns}
  `).get(
    randomUUID(), c.req.param('shopId')!.toLowerCase(), value.name, value.description, value.priceMinor, value.imageUrl,
    Number(value.isHalal), Number(value.isVegetarian), Number(value.isVegan), value.spiceLevel, now, now,
  )
  return c.json({ item: toItem(item) }, 201)
})

managerItems.patch('/:id', requireShopPermission('menu.write'), requireUuidParam('id', 'item'), requireJson, limitWriteBody, async (c) => {
  const body = await readJson(c)
  if (!body.ok) return body.response
  const result = validateInput(body.input, 'patch')
  if (result.fields) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: result.fields } }, 400)
  }
  const value = result.value
  const flag = (key: typeof flagFields[number]) => value[key] === undefined ? null : Number(value[key])
  let item: unknown
  try {
    item = database.prepare(`
      UPDATE menu_items SET
        name = CASE WHEN ? THEN ? ELSE name END,
        description = CASE WHEN ? THEN ? ELSE description END,
        price_minor = CASE WHEN ? THEN ? ELSE price_minor END,
        image_url = CASE WHEN ? THEN ? ELSE image_url END,
        is_halal = CASE WHEN ? THEN ? ELSE is_halal END,
        is_vegetarian = CASE WHEN ? THEN ? ELSE is_vegetarian END,
        is_vegan = CASE WHEN ? THEN ? ELSE is_vegan END,
        spice_level = CASE WHEN ? THEN ? ELSE spice_level END,
        updated_at = ?
      WHERE id = ? AND shop_id = ?
      RETURNING ${itemColumns}
    `).get(
      Number(Object.hasOwn(value, 'name')), value.name ?? null,
      Number(Object.hasOwn(value, 'description')), value.description ?? null,
      Number(Object.hasOwn(value, 'priceMinor')), value.priceMinor ?? null,
      Number(Object.hasOwn(value, 'imageUrl')), value.imageUrl ?? null,
      Number(Object.hasOwn(value, 'isHalal')), flag('isHalal'),
      Number(Object.hasOwn(value, 'isVegetarian')), flag('isVegetarian'),
      Number(Object.hasOwn(value, 'isVegan')), flag('isVegan'),
      Number(Object.hasOwn(value, 'spiceLevel')), value.spiceLevel ?? null,
      new Date().toISOString(), c.req.param('id').toLowerCase(), c.req.param('shopId')!.toLowerCase(),
    )
  } catch (error) {
    // e.g. PATCH { isVegetarian: false } on a stored vegan item.
    if (isVeganCheckFailure(error)) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: { isVegan: veganMessage } } }, 400)
    }
    throw error
  }
  if (!item) return c.json(itemNotFound, 404)
  return c.json({ item: toItem(item) })
})

managerItems.delete('/:id', requireShopPermission('menu.write'), requireUuidParam('id', 'item'), limitWriteBody, (c) => {
  const item = database.prepare('DELETE FROM menu_items WHERE id = ? AND shop_id = ? RETURNING id')
    .get(c.req.param('id').toLowerCase(), c.req.param('shopId')!.toLowerCase())
  if (!item) return c.json(itemNotFound, 404)
  return c.body(null, 204)
})

menuRoutes.route('/manager/shops/:shopId/menu-items', managerItems)
menuRoutes.route('/manager/shops/:shopId/members', memberRoutes)
