import { Flame, Leaf, Sprout } from 'lucide-react'
import { cn } from '@/lib/utils'

export type Dietary = { isHalal: boolean; isVegetarian: boolean; isVegan: boolean; spiceLevel: number }

export const spiceLabels = ['Not spicy', 'Mild', 'Medium', 'Hot'] as const

const badge = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium'

/** Shows only what the manager marked. Unmarked means "not stated", so nothing is shown for it. */
export function DietaryBadges({ item, className }: { item: Dietary; className?: string }) {
  const spice = item.spiceLevel >= 1 && item.spiceLevel <= 3 ? item.spiceLevel : 0
  if (!item.isHalal && !item.isVegetarian && !spice) return null
  return <ul className={cn('flex flex-wrap gap-1.5', className)} aria-label="Dietary information">
    {item.isHalal && <li className={cn(badge, 'border-border bg-background text-foreground')}>Halal</li>}
    {/* Vegan implies vegetarian, so show the stronger label only. */}
    {item.isVegan
      ? <li className={cn(badge, 'border-primary/30 bg-accent text-primary')}><Sprout className="size-3.5" aria-hidden="true" />Vegan</li>
      : item.isVegetarian && <li className={cn(badge, 'border-primary/30 bg-accent text-primary')}><Leaf className="size-3.5" aria-hidden="true" />Vegetarian</li>}
    {spice > 0 && <li className={cn(badge, 'border-secondary-foreground/30 bg-secondary text-secondary-foreground')}>
      <span className="flex" aria-hidden="true">{Array.from({ length: spice }, (_, index) => <Flame key={index} className="-mx-0.5 size-3.5" />)}</span>
      <span className="sr-only">Spice level: </span>{spiceLabels[spice]}
    </li>}
  </ul>
}
