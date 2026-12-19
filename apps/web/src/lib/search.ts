type Searchable = { name: string; description: string | null }

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase()
}

/** Literal, case-insensitive substring match on name and description. Keeps the input order. */
export function filterMenuItems<T extends Searchable>(items: readonly T[], query: string): readonly T[] {
  const needle = normalizeQuery(query)
  if (!needle) return items
  return items.filter(item =>
    item.name.toLowerCase().includes(needle)
    || (item.description?.toLowerCase().includes(needle) ?? false))
}
