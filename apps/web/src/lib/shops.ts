export type PublicShop = {
  slug: string
  name: string
  phone: string | null
  addressLine: string | null
  township: string | null
  region: string | null
}

export type ManagedShop = PublicShop & { id: string; itemCount: number; createdAt: string; updatedAt: string }

/** "Golden Bowl!" → "golden-bowl". Non-Latin names (e.g. Burmese) give "", so the manager types one. */
export function slugify(name: string): string {
  return name.normalize('NFKD').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
}

export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Accepts what people type in Myanmar and returns E.164 for the API:
 * "09 123 456 789" → "+959123456789", "+95 9 123…" → "+959123…". Returns null when blank.
 */
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s().-]/g, '')
  if (!compact) return null
  if (compact.startsWith('+')) return compact
  if (compact.startsWith('0')) return `+95${compact.slice(1)}`
  return compact
}

export function shopPlace(shop: Pick<PublicShop, 'township' | 'region'>): string | null {
  return [shop.township, shop.region].filter(Boolean).join(', ') || null
}
