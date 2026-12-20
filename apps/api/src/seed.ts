import { readdirSync } from 'node:fs'
import { many, one, pool, transaction } from './database.js'
import { demoShop, sampleItemId, sampleItems } from './sample-menu.js'

/**
 * Rerunnable sample data: the demo shop (/s/demo) with 30 items. Inserts only what is missing
 * (ON CONFLICT DO NOTHING), so manager edits survive reruns. Run db:migrate first.
 */
const images = readdirSync(new URL('../images/', import.meta.url), { withFileTypes: true })
  .filter(file => file.isFile() && !file.name.startsWith('.') && /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name))
  .map(file => file.name)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
if (images.length === 0) throw new Error('Add local raster images to apps/api/images before seeding.')

try {
  // The demo shop needs an OWNER: the oldest account.
  const demoExists = await one('SELECT 1 FROM shop WHERE id = $1', [demoShop.id])
  const owner = demoExists ? null : await one<{ id: string }>('SELECT id FROM "user" ORDER BY "createdAt" ASC, id ASC LIMIT 1')
  if (!demoExists && !owner) {
    throw new Error('The demo shop needs an owner. Run db:migrate and provision a manager (manager:create) before seeding.')
  }
  const inserted = await transaction(async client => {
    if (owner) {
      const now = new Date().toISOString()
      await client.query('INSERT INTO shop (id, slug, name, created_at, updated_at) VALUES ($1, $2, $3, $4, $4) ON CONFLICT DO NOTHING',
        [demoShop.id, demoShop.slug, demoShop.name, now])
      await client.query("INSERT INTO shop_member (shop_id, user_id, role, created_at) VALUES ($1, $2, 'OWNER', $3) ON CONFLICT DO NOTHING",
        [demoShop.id, owner.id, now])
    }
    const timestamp = new Date().toISOString()
    let count = 0
    for (const [index, item] of sampleItems.entries()) {
      const result = await client.query(`
        INSERT INTO menu_items (id, shop_id, name, description, price_minor, image_url,
          is_halal, is_vegetarian, is_vegan, spice_level, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, false, $7, $8, $9, $10, $10)
        ON CONFLICT (id) DO NOTHING
      `, [sampleItemId(index), demoShop.id, item.name, item.description, item.priceMinor,
        `/api/images/${encodeURIComponent(images[index % images.length])}`,
        item.vegetarian ?? false, item.vegan ?? false, item.spice, timestamp])
      count += result.rowCount ?? 0
    }
    return count
  })
  const [{ total }] = await many<{ total: number }>('SELECT count(*) AS total FROM menu_items WHERE shop_id = $1', [demoShop.id])
  console.log(`Menu seed complete: inserted ${inserted} items; the demo shop has ${total}; existing items preserved.`)
} finally {
  await pool.end()
}
