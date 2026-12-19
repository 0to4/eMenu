import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { auth } from './auth.js'
import { database } from './database.js'
import { sampleItemId, sampleItems } from './sample-menu.js'

export function migrateMenu() {
  const migration = readFileSync(new URL('../migrations/001_menu_items.sql', import.meta.url), 'utf8')
  database.exec(migration)
  database.exec('CREATE TABLE IF NOT EXISTS menu_migrations (version INTEGER PRIMARY KEY)')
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
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export const menuRoutes = new Hono()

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

const requireManager: MiddlewareHandler = async (c, next) => {
  c.header('Cache-Control', 'no-store')
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) {
    return c.json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to continue.' } }, 401)
  }
  const origin = c.req.header('Origin')
  if (origin && origin !== new URL(auth.options.baseURL as string).origin) {
    return c.json({ error: { code: 'INVALID_ORIGIN', message: 'Origin not allowed.' } }, 403)
  }
  await next()
}

const requireJson: MiddlewareHandler = async (c, next) => {
  const contentType = c.req.header('Content-Type') ?? ''
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(contentType)) {
    return c.json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Use application/json with UTF-8 encoding.' } }, 415)
  }
  await next()
}

const limitWriteBody = bodyLimit({
  maxSize: 32 * 1024,
  onError: (c) => c.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 32 KiB.' } }, 413),
})

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const requireItemId: MiddlewareHandler = async (c, next) => {
  if (!uuidPattern.test(c.req.param('id') ?? '')) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Supply a valid item UUID.' } }, 400)
  }
  await next()
}

menuRoutes.onError((_error, c) => c.json({
  error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
}, 500))

menuRoutes.get('/menu-items', (c) => {
  const items = database.prepare(`
    SELECT ${itemColumns}
    FROM menu_items
    ORDER BY created_at ASC, id ASC
  `).all().map(toItem)

  c.header('Cache-Control', 'no-store')
  return c.json({ items })
})

menuRoutes.get('/menu-items/:id', requireItemId, (c) => {
  const item = database.prepare(`
    SELECT ${itemColumns}
    FROM menu_items
    WHERE id = ?
  `).get(c.req.param('id').toLowerCase())

  c.header('Cache-Control', 'no-store')
  if (!item) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Menu item not found.' } }, 404)
  }
  return c.json({ item: toItem(item) })
})

menuRoutes.post('/menu-items', requireManager, requireJson, limitWriteBody, async (c) => {
  let input: unknown
  try {
    input = await c.req.json()
  } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400)
  }
  const result = validateInput(input, 'create')
  if (result.fields) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: result.fields } }, 400)
  }

  const value = result.value
  const now = new Date().toISOString()
  const item = database.prepare(`
    INSERT INTO menu_items (id, name, description, price_minor, image_url,
      is_halal, is_vegetarian, is_vegan, spice_level, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING ${itemColumns}
  `).get(
    randomUUID(), value.name, value.description, value.priceMinor, value.imageUrl,
    Number(value.isHalal), Number(value.isVegetarian), Number(value.isVegan), value.spiceLevel, now, now,
  )
  return c.json({ item: toItem(item) }, 201)
})

menuRoutes.patch('/menu-items/:id', requireManager, requireItemId, requireJson, limitWriteBody, async (c) => {
  let input: unknown
  try {
    input = await c.req.json()
  } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400)
  }
  const result = validateInput(input, 'patch')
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
      WHERE id = ?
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
      new Date().toISOString(), c.req.param('id').toLowerCase(),
    )
  } catch (error) {
    // e.g. PATCH { isVegetarian: false } on a stored vegan item.
    if (isVeganCheckFailure(error)) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields: { isVegan: veganMessage } } }, 400)
    }
    throw error
  }
  if (!item) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Menu item not found.' } }, 404)
  }
  return c.json({ item: toItem(item) })
})

menuRoutes.delete('/menu-items/:id', requireManager, requireItemId, limitWriteBody, (c) => {
  const item = database.prepare('DELETE FROM menu_items WHERE id = ? RETURNING id')
    .get(c.req.param('id').toLowerCase())
  if (!item) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Menu item not found.' } }, 404)
  }
  return c.body(null, 204)
})
