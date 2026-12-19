// Sample food and drinks for the seed. Row N gets ID e6e00000-0000-4000-8000-<N padded to 12>.
// Dietary values are sample data inferred from each description. No sample item is marked
// halal: that is a claim only a restaurant manager can make.
export type SampleItem = {
  name: string
  description: string
  priceMinor: number
  vegetarian?: boolean
  vegan?: boolean
  spice: 0 | 1 | 2 | 3
}

export const sampleItems: readonly SampleItem[] = [
  { name: 'Mohinga', description: 'Rice noodles in a fragrant fish broth with banana stem, chickpea fritters, and lime.', priceMinor: 3500, spice: 1 },
  { name: 'Shan Noodles', description: 'Rice noodles with tomato chicken sauce, pickled mustard greens, and crushed peanuts.', priceMinor: 4500, spice: 1 },
  { name: 'Coconut Chicken Noodles', description: 'Egg noodles in creamy coconut chicken broth with boiled egg and crispy noodles.', priceMinor: 5000, spice: 0 },
  // Tea leaf, ginger and tofu salads are often dressed with dried shrimp or fish sauce: not marked vegetarian.
  { name: 'Tea Leaf Salad', description: 'Fermented tea leaves tossed with cabbage, tomatoes, fried beans, peanuts, and sesame.', priceMinor: 4000, spice: 2 },
  { name: 'Ginger Salad', description: 'Shredded ginger with cabbage, crunchy lentils, roasted peanuts, and a lime dressing.', priceMinor: 3500, spice: 1 },
  { name: 'Tofu Salad', description: 'Shan chickpea tofu with garlic oil, toasted sesame, coriander, and tamarind dressing.', priceMinor: 3500, spice: 1 },
  { name: 'Samosa Salad', description: 'Crispy vegetable samosas with cabbage, chickpeas, and a warm tangy lentil sauce.', priceMinor: 4000, vegetarian: true, spice: 1 },
  { name: 'Nan Gyi Thoke', description: 'Thick rice noodles mixed with chicken curry, chickpea powder, and sliced boiled egg.', priceMinor: 5000, spice: 1 },
  { name: 'Chicken Biryani', description: 'Spiced basmati rice layered with tender chicken, served with cucumber salad.', priceMinor: 7500, spice: 1 },
  { name: 'Chicken Curry with Rice', description: 'Slow-cooked chicken in an onion and turmeric gravy with steamed rice.', priceMinor: 6500, spice: 1 },
  { name: 'Pork Curry with Rice', description: 'Tender pork simmered with ginger and garlic, served with steamed rice.', priceMinor: 7000, spice: 1 },
  { name: 'Beef Curry with Rice', description: 'Slow-braised beef in a rich spiced gravy with steamed rice and pickled vegetables.', priceMinor: 8000, spice: 2 },
  { name: 'Fish Curry with Rice', description: 'Fresh fish cooked in a tomato and lemongrass sauce, served with steamed rice.', priceMinor: 6500, spice: 1 },
  { name: 'Prawn Curry with Rice', description: 'Prawns simmered in a tomato and garlic curry, served with steamed rice.', priceMinor: 9000, spice: 2 },
  { name: 'Vegetable Curry with Rice', description: 'Seasonal vegetables in a mild turmeric curry with steamed rice.', priceMinor: 5000, vegetarian: true, spice: 1 },
  { name: 'Egg Fried Rice', description: 'Wok-fried rice with eggs, carrots, spring onions, and crispy garlic.', priceMinor: 4500, vegetarian: true, spice: 0 },
  { name: 'Chicken Fried Rice', description: 'Wok-fried rice with chicken, egg, seasonal vegetables, and spring onions.', priceMinor: 5500, spice: 0 },
  { name: 'Vegetable Fried Noodles', description: 'Stir-fried wheat noodles with cabbage, carrots, mushrooms, and soy sauce.', priceMinor: 4500, vegetarian: true, vegan: true, spice: 0 },
  { name: 'Chicken Fried Noodles', description: 'Stir-fried wheat noodles with chicken, egg, cabbage, and garlic.', priceMinor: 5500, spice: 0 },
  { name: 'Grilled Chicken Skewers', description: 'Turmeric-marinated chicken skewers with a tangy tamarind dipping sauce.', priceMinor: 6000, spice: 1 },
  { name: 'Crispy Spring Rolls', description: 'Golden vegetable spring rolls served with sweet chilli dipping sauce.', priceMinor: 3500, vegetarian: true, vegan: true, spice: 1 },
  { name: 'Chickpea Fritters', description: 'Crispy chickpea fritters with fresh coriander and a tamarind dipping sauce.', priceMinor: 2500, vegetarian: true, vegan: true, spice: 0 },
  { name: 'Sticky Rice with Coconut', description: 'Steamed sticky rice topped with freshly grated coconut and toasted sesame.', priceMinor: 2500, vegetarian: true, vegan: true, spice: 0 },
  { name: 'Shwe Yin Aye', description: 'Chilled coconut milk dessert with bread, sago pearls, jelly, and sticky rice.', priceMinor: 3000, vegetarian: true, spice: 0 },
  { name: 'Burmese Milk Tea', description: 'Strong brewed black tea balanced with condensed and evaporated milk.', priceMinor: 2000, vegetarian: true, spice: 0 },
  { name: 'Iced Milk Tea', description: 'Sweet Burmese milk tea poured over ice.', priceMinor: 2500, vegetarian: true, spice: 0 },
  { name: 'Lime Soda', description: 'Fresh lime juice and sparkling water over ice with a touch of sugar.', priceMinor: 2500, vegetarian: true, vegan: true, spice: 0 },
  { name: 'Fresh Watermelon Juice', description: 'Freshly blended watermelon served chilled.', priceMinor: 3000, vegetarian: true, vegan: true, spice: 0 },
  { name: 'Iced Black Coffee', description: 'Freshly brewed black coffee served over ice.', priceMinor: 2500, vegetarian: true, vegan: true, spice: 0 },
  { name: 'Bottled Water', description: 'A chilled bottle of drinking water.', priceMinor: 1000, vegetarian: true, vegan: true, spice: 0 },
]

/** Default shop for the sample items and for items that existed before shops (migration 4). */
export const demoShop = { id: 'e6e5a000-0000-4000-8000-000000000001', slug: 'demo', name: 'eMenu Demo' } as const

export function sampleItemId(index: number): string {
  return `e6e00000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
}
