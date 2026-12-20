import type { PublicShop } from '@/lib/shops'

/**
 * A Google Maps search link for the shop's written address. A plain link: nothing is sent to
 * Google until the visitor taps it. Null when the shop has no address details at all.
 */
export function directionsUrl(shop: Pick<PublicShop, 'name' | 'addressLine' | 'township' | 'region'>): string | null {
  const parts = [shop.addressLine, shop.township, shop.region].filter(Boolean)
  if (parts.length === 0) return null
  const query = [shop.name, ...parts, 'Myanmar'].join(', ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
