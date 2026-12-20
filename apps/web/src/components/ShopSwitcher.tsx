import { useNavigate } from 'react-router-dom'
import { Check, ChevronsUpDown, LayoutGrid, Plus, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { roleLabels, type ManagedShop } from '@/lib/shops'

/** Jump between the manager's own shops, back to the Shop Board, or to a new shop. */
export function ShopSwitcher({ shops, current }: { shops: ManagedShop[]; current: ManagedShop }) {
  const navigate = useNavigate()
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" size="lg" className="max-w-full min-w-0 justify-between gap-2" aria-label={`Switch shop. Current shop: ${current.name}`}>
        <Store data-icon="inline-start" />
        <span className="truncate">{current.name}</span>
        <ChevronsUpDown className="opacity-60" aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
      <DropdownMenuLabel>Your shops</DropdownMenuLabel>
      <DropdownMenuGroup>
        {shops.map(shop => <DropdownMenuItem key={shop.id} onSelect={() => navigate(`/panel/shops/${shop.id}`)}
          aria-current={shop.id === current.id ? 'page' : undefined}>
          <span className="min-w-0 flex-1 truncate">{shop.name}</span>
          <span className="text-xs text-muted-foreground">{roleLabels[shop.role]}</span>
          {shop.id === current.id && <Check aria-hidden="true" />}
        </DropdownMenuItem>)}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => navigate('/panel')}><LayoutGrid aria-hidden="true" />All shops</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => navigate('/panel?new=1')}><Plus aria-hidden="true" />New shop…</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}
