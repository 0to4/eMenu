import { readdirSync } from 'node:fs'
import { database } from './database.js'
import { migrateMenu } from './menu.js'

const items = [
  ['Mohinga', 'Rice noodles in a fragrant fish broth with banana stem, chickpea fritters, and lime.', 3500],
  ['Shan Noodles', 'Rice noodles with tomato chicken sauce, pickled mustard greens, and crushed peanuts.', 4500],
  ['Coconut Chicken Noodles', 'Egg noodles in creamy coconut chicken broth with boiled egg and crispy noodles.', 5000],
  ['Tea Leaf Salad', 'Fermented tea leaves tossed with cabbage, tomatoes, fried beans, peanuts, and sesame.', 4000],
  ['Ginger Salad', 'Shredded ginger with cabbage, crunchy lentils, roasted peanuts, and a lime dressing.', 3500],
  ['Tofu Salad', 'Shan chickpea tofu with garlic oil, toasted sesame, coriander, and tamarind dressing.', 3500],
  ['Samosa Salad', 'Crispy vegetable samosas with cabbage, chickpeas, and a warm tangy lentil sauce.', 4000],
  ['Nan Gyi Thoke', 'Thick rice noodles mixed with chicken curry, chickpea powder, and sliced boiled egg.', 5000],
  ['Chicken Biryani', 'Spiced basmati rice layered with tender chicken, served with cucumber salad.', 7500],
  ['Chicken Curry with Rice', 'Slow-cooked chicken in an onion and turmeric gravy with steamed rice.', 6500],
  ['Pork Curry with Rice', 'Tender pork simmered with ginger and garlic, served with steamed rice.', 7000],
  ['Beef Curry with Rice', 'Slow-braised beef in a rich spiced gravy with steamed rice and pickled vegetables.', 8000],
  ['Fish Curry with Rice', 'Fresh fish cooked in a tomato and lemongrass sauce, served with steamed rice.', 6500],
  ['Prawn Curry with Rice', 'Prawns simmered in a tomato and garlic curry, served with steamed rice.', 9000],
  ['Vegetable Curry with Rice', 'Seasonal vegetables in a mild turmeric curry with steamed rice.', 5000],
  ['Egg Fried Rice', 'Wok-fried rice with eggs, carrots, spring onions, and crispy garlic.', 4500],
  ['Chicken Fried Rice', 'Wok-fried rice with chicken, egg, seasonal vegetables, and spring onions.', 5500],
  ['Vegetable Fried Noodles', 'Stir-fried wheat noodles with cabbage, carrots, mushrooms, and soy sauce.', 4500],
  ['Chicken Fried Noodles', 'Stir-fried wheat noodles with chicken, egg, cabbage, and garlic.', 5500],
  ['Grilled Chicken Skewers', 'Turmeric-marinated chicken skewers with a tangy tamarind dipping sauce.', 6000],
  ['Crispy Spring Rolls', 'Golden vegetable spring rolls served with sweet chilli dipping sauce.', 3500],
  ['Chickpea Fritters', 'Crispy chickpea fritters with fresh coriander and a tamarind dipping sauce.', 2500],
  ['Sticky Rice with Coconut', 'Steamed sticky rice topped with freshly grated coconut and toasted sesame.', 2500],
  ['Shwe Yin Aye', 'Chilled coconut milk dessert with bread, sago pearls, jelly, and sticky rice.', 3000],
  ['Burmese Milk Tea', 'Strong brewed black tea balanced with condensed and evaporated milk.', 2000],
  ['Iced Milk Tea', 'Sweet Burmese milk tea poured over ice.', 2500],
  ['Lime Soda', 'Fresh lime juice and sparkling water over ice with a touch of sugar.', 2500],
  ['Fresh Watermelon Juice', 'Freshly blended watermelon served chilled.', 3000],
  ['Iced Black Coffee', 'Freshly brewed black coffee served over ice.', 2500],
  ['Bottled Water', 'A chilled bottle of drinking water.', 1000],
] as const

const images = readdirSync(new URL('../images/', import.meta.url), { withFileTypes: true })
  .filter(file => file.isFile() && !file.name.startsWith('.') && /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name))
  .map(file => file.name)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
if (images.length === 0) throw new Error('Add local raster images to apps/api/images before seeding.')

migrateMenu()

const insert = database.prepare(`
  INSERT INTO menu_items (id, name, description, price_minor, image_url, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (id) DO NOTHING
`)

const timestamp = new Date().toISOString()
let inserted = 0

database.exec('BEGIN IMMEDIATE')
try {
  for (const [index, [name, description, priceMinor]] of items.entries()) {
    const id = `e6e00000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
    const result = insert.run(
      id,
      name,
      description,
      priceMinor,
      `/api/images/${encodeURIComponent(images[index % images.length])}`,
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
