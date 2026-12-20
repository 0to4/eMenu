// One list per shop: pruning stale IDs against one shop's menu must not erase another shop's picks.
// The pre-shop key `emenu:favorites:v1` is no longer read.
export const favoritesStorageKey = (shopSlug: string) => `emenu:favorites:v2:${shopSlug}`

type StoredFavorites = { ids: string[]; unavailable: boolean }

export function readFavorites(key: string): StoredFavorites {
  let raw: string | null
  try {
    raw = globalThis.localStorage.getItem(key)
  } catch {
    return { ids: [], unavailable: true }
  }
  if (raw === null) return { ids: [], unavailable: false }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return { ids: [], unavailable: false }
    return {
      ids: [...new Set(parsed.filter((id): id is string => typeof id === 'string'))],
      unavailable: false,
    }
  } catch {
    return { ids: [], unavailable: false }
  }
}

export function writeFavorites(key: string, ids: Iterable<string>): boolean {
  try {
    globalThis.localStorage.setItem(key, JSON.stringify([...ids]))
    return true
  } catch {
    return false
  }
}

export function pruneFavorites(ids: Iterable<string>, availableIds: ReadonlySet<string>): string[] {
  return [...new Set(ids)].filter(id => availableIds.has(id))
}
