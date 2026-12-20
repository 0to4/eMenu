import { useNavigate } from 'react-router-dom'
import { Check, ChevronsUpDown, LayoutGrid, Plus, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSidebar } from '@/components/ui/sidebar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { roleLabels, type ManagedShop } from '@/lib/shops'

/** Jump between the manager's own shops, back to the Shop Board, or to a new shop. */
export function ShopSwitcher({ shops, current }: { shops: ManagedShop[]; current?: ManagedShop }) {
  const navigate = useNavigate()
  // Lives in the panel sidebar; on phones the sidebar is a sheet that should close after choosing.
  const { isMobile, setOpenMobile } = useSidebar()
  const go = (to: string) => { if (isMobile) setOpenMobile(false); navigate(to) }
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" size="lg" className="min-h-11 w-full max-w-full min-w-0 justify-between gap-2 bg-background"
        aria-label={current ? `Switch shop. Current shop: ${current.name}` : 'Choose a shop'}>
        <Store data-icon="inline-start" />
        <span className="min-w-0 flex-1 truncate text-left">{current?.name ?? 'Choose a shop'}</span>
        <ChevronsUpDown className="opacity-60" aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
      <DropdownMenuLabel>Your shops</DropdownMenuLabel>
      <DropdownMenuGroup>
        {shops.map(shop => <DropdownMenuItem key={shop.id} onSelect={() => go(`/panel/shops/${shop.id}`)}
          aria-current={shop.id === current?.id ? 'page' : undefined}>
          <span className="min-w-0 flex-1 truncate">{shop.name}</span>
          <span className="text-xs text-muted-foreground">{roleLabels[shop.role]}</span>
          {shop.id === current?.id && <Check aria-hidden="true" />}
        </DropdownMenuItem>)}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => go('/panel')}><LayoutGrid aria-hidden="true" />All shops</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => go('/panel?new=1')}><Plus aria-hidden="true" />New shop…</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}
