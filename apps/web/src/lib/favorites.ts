export const FAVORITES_STORAGE_KEY = 'emenu:favorites:v1'

type StoredFavorites = { ids: string[]; unavailable: boolean }

export function readFavorites(): StoredFavorites {
  let raw: string | null
  try {
    raw = globalThis.localStorage.getItem(FAVORITES_STORAGE_KEY)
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

export function writeFavorites(ids: Iterable<string>): boolean {
  try {
    globalThis.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...ids]))
    return true
  } catch {
    return false
  }
}

export function pruneFavorites(ids: Iterable<string>, availableIds: ReadonlySet<string>): string[] {
  return [...new Set(ids)].filter(id => availableIds.has(id))
}
