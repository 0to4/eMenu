import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Info, LayoutGrid, LoaderCircle, LogOut, Plus, QrCode, UtensilsCrossed, Users } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from '@/components/ui/sidebar'
import { MenuQrDialog } from '@/components/MenuQrDialog'
import { RoleBadge } from '@/components/ShopMembers'
import { ShopSwitcher } from '@/components/ShopSwitcher'
import { roleLabels, type ManagedShop } from '@/lib/shops'

export type PanelView = 'board' | 'menu' | 'info' | 'members'
type User = { id: string; username: string; name: string }

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || '?'

/** A sidebar link that also closes the mobile sheet after navigating. */
function NavLink({ to, icon, label, active, external }: { to: string; icon: ReactNode; label: string; active?: boolean; external?: boolean }) {
  const { isMobile, setOpenMobile } = useSidebar()
  return <SidebarMenuItem>
    <SidebarMenuButton asChild isActive={active} className="min-h-11">
      <Link to={to} aria-current={active ? 'page' : undefined} onClick={() => { if (isMobile) setOpenMobile(false) }}
        target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}>
        {icon}<span>{label}</span>{external && <ExternalLink className="ml-auto size-3.5 opacity-60" aria-hidden="true" />}
      </Link>
    </SidebarMenuButton>
  </SidebarMenuItem>
}

function UserMenu({ user, onSignOut, signingOut }: { user: User; onSignOut: () => void; signingOut: boolean }) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon-lg" className="min-h-11 min-w-11 rounded-full" aria-label={`Account menu for ${user.name}`}>
        <Avatar className="size-8"><AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">{initials(user.name)}</AvatarFallback></Avatar>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuLabel className="flex flex-col gap-0.5">
        <span className="truncate font-semibold">{user.name}</span>
        <span className="truncate text-xs font-normal text-muted-foreground">@{user.username}</span>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={signingOut} onSelect={event => { event.preventDefault(); onSignOut() }}>
        {signingOut ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <LogOut aria-hidden="true" />}
        {signingOut ? 'Signing out…' : 'Sign out'}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}

/**
 * Manager panel shell. Desktop: a fixed sidebar with the shop switcher, navigation and the
 * signed-in user with Sign out at the bottom. Phone: a sticky top bar whose menu button slides
 * the same sidebar in, plus an account menu with Sign out. Sign out never needs scrolling.
 */
export function PanelLayout({ user, shops, current, view, title, onSignOut, signingOut, children }: {
  user: User
  shops: ManagedShop[] | null
  current?: ManagedShop
  view: PanelView
  title: string
  onSignOut: () => void
  signingOut: boolean
  children: ReactNode
}) {
  const base = current ? `/panel/shops/${current.id}` : ''
  return <SidebarProvider>
    <Sidebar>
      <SidebarHeader className="gap-3 p-3">
        <Link to="/panel" className="flex min-h-11 items-center rounded-lg px-2 text-lg font-semibold tracking-tight text-primary focus-visible:outline-2 focus-visible:outline-ring">eMenu</Link>
        {shops && shops.length > 0 && <ShopSwitcher shops={shops} current={current} />}
      </SidebarHeader>
      <SidebarContent>
        {current && <SidebarGroup>
          <SidebarGroupLabel>This shop</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <NavLink to={base} icon={<UtensilsCrossed />} label="Menu" active={view === 'menu'} />
              <NavLink to={`${base}/info`} icon={<Info />} label="Shop info" active={view === 'info'} />
              <NavLink to={`${base}/members`} icon={<Users />} label="Members" active={view === 'members'} />
              <NavLink to={`/s/${current.slug}`} icon={<ExternalLink />} label="View public menu" external />
              <SidebarMenuItem>
                <MenuQrDialog shopSlug={current.slug} shopName={current.name}
                  trigger={<SidebarMenuButton className="min-h-11"><QrCode /><span>Menu QR code</span></SidebarMenuButton>} />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>}
        <SidebarGroup>
          <SidebarGroupLabel>Shops</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <NavLink to="/panel" icon={<LayoutGrid />} label="All shops" active={view === 'board'} />
              <NavLink to="/panel?new=1" icon={<Plus />} label="New shop" />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-2 border-t p-3">
        <div className="flex min-w-0 items-center gap-3 px-1">
          <Avatar className="size-9"><AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">{initials(user.name)}</AvatarFallback></Avatar>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">{user.name}</span>
            <span className="truncate text-xs text-muted-foreground">@{user.username}{current ? ` · ${roleLabels[current.role]}` : ''}</span>
          </div>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton className="min-h-11" onClick={onSignOut} disabled={signingOut} aria-busy={signingOut}>
              {signingOut ? <LoaderCircle className="animate-spin motion-reduce:animate-none" /> : <LogOut />}
              <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
    <SidebarInset className="min-w-0">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-6">
        <SidebarTrigger className="size-11" aria-label="Open or close navigation" />
        <p className="min-w-0 flex-1 truncate font-semibold" aria-hidden="true">{title}</p>
        {current && <span className="hidden sm:inline-flex"><RoleBadge role={current.role} /></span>}
        <UserMenu user={user} onSignOut={onSignOut} signingOut={signingOut} />
      </header>
      <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6 px-4 pt-5 pb-12 sm:px-6 sm:pt-8">
        {children}
      </div>
    </SidebarInset>
  </SidebarProvider>
}
