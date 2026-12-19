import { readdirSync } from 'node:fs'
import { database } from './database.js'
import { firstManagerId, insertDemoShop, migrateMenu } from './menu.js'
import { demoShop, sampleItemId, sampleItems } from './sample-menu.js'

const images = readdirSync(new URL('../images/', import.meta.url), { withFileTypes: true })
  .filter(file => file.isFile() && !file.name.startsWith('.') && /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name))
  .map(file => file.name)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
if (images.length === 0) throw new Error('Add local raster images to apps/api/images before seeding.')

migrateMenu()

// Sample items live in the demo shop, which needs an owner.
const demoExists = database.prepare('SELECT 1 FROM shop WHERE id = ?').get(demoShop.id)
const owner = demoExists ? null : firstManagerId()
if (!demoExists && !owner) {
  database.close()
  throw new Error('The demo shop needs an owner. Run db:migrate and provision a manager (manager:create) before seeding.')
}

const insert = database.prepare(`
  INSERT INTO menu_items (id, shop_id, name, description, price_minor, image_url,
    is_halal, is_vegetarian, is_vegan, spice_level, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
  ON CONFLICT (id) DO NOTHING
`)

const timestamp = new Date().toISOString()
let inserted = 0

database.exec('BEGIN IMMEDIATE')
try {
  if (owner) insertDemoShop(owner)
  for (const [index, item] of sampleItems.entries()) {
    const result = insert.run(
      sampleItemId(index),
      demoShop.id,
      item.name,
      item.description,
      item.priceMinor,
      `/api/images/${encodeURIComponent(images[index % images.length])}`,
      Number(item.vegetarian ?? false),
      Number(item.vegan ?? false),
      item.spice,
      timestamp,
      timestamp,
    )
    inserted += Number(result.changes)
  }
  database.exec('COMMIT')
} catch (error) {
  database.exec('ROLLBACK')
  throw error
} finally {
  database.close()
}

console.log(`Menu seed complete: inserted ${inserted} items; existing items preserved.`)
