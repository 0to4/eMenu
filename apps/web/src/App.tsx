import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Heart, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { authClient } from '@/lib/auth-client'
import { pruneFavorites, readFavorites, writeFavorites } from '@/lib/favorites'
import { filterMenuItems, normalizeQuery } from '@/lib/search'
import { cn } from '@/lib/utils'
import { AdminMenu, type MenuItem } from '@/components/AdminMenu'
import { DietaryBadges } from '@/components/DietaryBadges'
import { MenuQrDialog } from '@/components/MenuQrDialog'

type Manager = { id: string; username: string; name: string }
type ManagerState = { status: 'loading' } | { status: 'error' } | { status: 'anonymous' } | { status: 'ready'; user: Manager }
const price = new Intl.NumberFormat('en-MM', {
  style: 'currency', currency: 'MMK', currencyDisplay: 'code',
  minimumFractionDigits: 0, maximumFractionDigits: 0,
})

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl items-center px-5 py-5 sm:px-6">
          <Link to="/" className="text-xl font-semibold tracking-tight text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">eMenu</Link>
        </div>
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10 sm:px-6 sm:py-14">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        {children}
      </main>
    </div>
  )
}

function Failure({ title, children, retry }: { title: string; children: ReactNode; retry?: () => void }) {
  return <div className="flex max-w-lg flex-col gap-4">
    <Alert variant="destructive"><AlertTitle>{title}</AlertTitle><AlertDescription>{children}</AlertDescription></Alert>
    {retry && <Button variant="outline" size="lg" className="w-fit" onClick={retry}>Try again</Button>}
  </div>
}

function MenuImage({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false)
  return <div className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted">
    {url && !failed
      ? <img src={url} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailed(true)} />
      : <span className="text-sm text-muted-foreground">Image unavailable</span>}
  </div>
}

function PublicMenu() {
  const [items, setItems] = useState<MenuItem[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [storedFavorites] = useState(readFavorites)
  const [favoriteIds, setFavoriteIds] = useState<ReadonlySet<string>>(() => new Set(storedFavorites.ids))
  const [favoritesUnavailable, setFavoritesUnavailable] = useState(storedFavorites.unavailable)
  const [query, setQuery] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const searching = normalizeQuery(query) !== ''
  const visibleItems = useMemo(() => filterMenuItems(items ?? [], query), [items, query])

  function clearSearch() {
    setQuery('')
    searchInput.current?.focus()
  }

  useEffect(() => {
    setFavoritesUnavailable(!writeFavorites(favoriteIds))
  }, [favoriteIds])

  useEffect(() => {
    if (!items) return
    const availableIds = new Set(items.map(item => item.id))
    const remaining = pruneFavorites(favoriteIds, availableIds)
    if (remaining.length !== favoriteIds.size) setFavoriteIds(new Set(remaining))
  }, [items, favoriteIds])

  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    setItems(null)
    void fetch('/api/menu-items', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Menu request failed')
        const data: { items: MenuItem[] } = await response.json()
        if (!controller.signal.aborted) setItems(data.items)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [attempt])

  function toggleFavorite(id: string) {
    setFavoriteIds(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return <Shell title="Menu">
    <p className="text-muted-foreground">Food and drinks. All prices in Myanmar kyat (MMK).</p>
    {favoritesUnavailable && <Alert className="max-w-2xl">
      <AlertCircle />
      <AlertTitle>Favorites aren’t being saved</AlertTitle>
      <AlertDescription>Your picks will stay for this visit. Allow site storage in your browser to keep them after you leave.</AlertDescription>
    </Alert>}
    {error ? <Failure title="Could not load the menu" retry={() => setAttempt(value => value + 1)}>Check your connection and try again.</Failure>
      : items === null ? <section aria-busy="true" aria-label="Loading menu">
        <p role="status" className="sr-only">Loading menu…</p>
        <div className="grid grid-cols-2 gap-5 lg:grid-cols-3" aria-hidden="true">{[0, 1, 2].map(id => <Skeleton key={id} className="h-80 motion-reduce:animate-none" />)}</div>
      </section>
      : items.length === 0 ? <Empty className="border"><EmptyHeader><EmptyTitle>No menu items yet.</EmptyTitle><EmptyDescription>Please check back later.</EmptyDescription></EmptyHeader></Empty>
      : <>
      <search className="flex flex-col gap-3">
        <Field className="max-w-xl">
          <FieldLabel htmlFor="menu-search">Search the menu</FieldLabel>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                ref={searchInput}
                id="menu-search"
                type="search"
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Food or drink name"
                autoComplete="off"
                spellCheck={false}
                aria-describedby="menu-search-count"
                className="h-11 pl-9 [&::-webkit-search-cancel-button]:appearance-none"
              />
            </div>
            {searching && <Button type="button" variant="outline" size="lg" className="h-11 shrink-0" onClick={clearSearch}>
              <X aria-hidden="true" />Clear search
            </Button>}
          </div>
        </Field>
        <p id="menu-search-count" role="status" className="text-sm text-muted-foreground">
          {searching ? `${visibleItems.length} of ${items.length} items match` : `${items.length} items`}
        </p>
      </search>
      {visibleItems.length === 0 ? <Empty className="border">
        <EmptyHeader>
          <EmptyTitle className="break-all">No items match “{query.trim()}”.</EmptyTitle>
          <EmptyDescription>Try a shorter or different word.</EmptyDescription>
        </EmptyHeader>
        <Button type="button" variant="outline" size="lg" onClick={clearSearch}>Clear search</Button>
      </Empty>
      : <ul className="grid grid-cols-2 gap-5 lg:grid-cols-3">{visibleItems.map(item => {
        const favorite = favoriteIds.has(item.id)
        return <li key={item.id} className="min-w-0">
          <Card className={cn(
            'relative h-full transition-shadow hover:shadow-md motion-reduce:transition-none',
            favorite && 'ring-2 ring-secondary',
            'has-[a:focus-visible]:ring-[3px] has-[a:focus-visible]:ring-ring',
          )}>
            <CardContent><MenuImage key={item.imageUrl} url={item.imageUrl} /></CardContent>
            <CardHeader>
              <CardTitle>
                <h2 className="break-words">
                  {/* Stretched link: the ::after box makes the whole card the click target. */}
                  <Link to={`/menu/${item.id}`} className="outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-['']">{item.name}</Link>
                </h2>
              </CardTitle>
              <CardAction>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-pressed={favorite}
                  className={cn(
                    'relative z-10 min-h-11 min-w-11 rounded-full border border-border/70',
                    favorite
                      ? 'bg-secondary text-secondary-foreground hover:bg-secondary hover:text-secondary-foreground'
                      : 'text-muted-foreground hover:bg-secondary hover:text-secondary-foreground',
                  )}
                  onClick={event => {
                    event.preventDefault()
                    event.stopPropagation()
                    toggleFavorite(item.id)
                  }}
                >
                  <Heart className={cn('size-5', favorite && 'fill-current')} aria-hidden="true" />
                </Button>
              </CardAction>
            </CardHeader>
            <DietaryBadges item={item} className="px-(--card-spacing)" />
            {item.description && <CardContent><p className="whitespace-pre-line break-words leading-relaxed text-muted-foreground">{item.description}</p></CardContent>}
            <CardFooter className="mt-auto"><p className="font-semibold text-secondary-foreground">{price.format(item.priceMinor)}</p></CardFooter>
          </Card>
        </li>
      })}</ul>}
      </>}
  </Shell>
}

type DetailState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'missing' }
  | { status: 'ready'; item: MenuItem }

function MenuItemDetails() {
  const { id = '' } = useParams()
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    void fetch(`/api/menu-items/${encodeURIComponent(id)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        // 400 = not a valid item ID, 404 = no such item. Both mean "this link leads nowhere".
        if (response.status === 400 || response.status === 404) {
          if (!controller.signal.aborted) setState({ status: 'missing' })
          return
        }
        if (!response.ok) throw new Error('Item request failed')
        const data: { item: MenuItem } = await response.json()
        if (!controller.signal.aborted) setState({ status: 'ready', item: data.item })
      }).catch(() => { if (!controller.signal.aborted) setState({ status: 'error' }) })
    return () => controller.abort()
  }, [id, attempt])

  const backLink = <Button asChild variant="outline" size="lg" className="w-fit"><Link to="/"><ArrowLeft aria-hidden="true" />Back to menu</Link></Button>

  if (state.status === 'ready') {
    const { item } = state
    return <Shell title={item.name}>
      {backLink}
      <article className="grid gap-8 md:grid-cols-2 md:items-start">
        <div className="overflow-hidden rounded-xl border"><MenuImage key={item.imageUrl} url={item.imageUrl} /></div>
        <div className="flex min-w-0 flex-col gap-5">
          <p className="text-2xl font-semibold text-secondary-foreground">{price.format(item.priceMinor)}</p>
          <DietaryBadges item={item} />
          {item.description && <p className="whitespace-pre-line break-words text-lg leading-relaxed text-muted-foreground">{item.description}</p>}
        </div>
      </article>
    </Shell>
  }

  return <Shell title={state.status === 'missing' ? 'Item not found' : 'Menu item'}>
    {state.status === 'loading' ? <section aria-busy="true" aria-label="Loading menu item" className="flex flex-col gap-8">
        <p role="status" className="sr-only">Loading menu item…</p>
        <div className="grid gap-8 md:grid-cols-2" aria-hidden="true">
          <Skeleton className="aspect-[4/3] motion-reduce:animate-none" />
          <div className="flex flex-col gap-4"><Skeleton className="h-8 w-32 motion-reduce:animate-none" /><Skeleton className="h-24 motion-reduce:animate-none" /></div>
        </div>
      </section>
      : state.status === 'error' ? <Failure title="Could not load this item" retry={() => setAttempt(value => value + 1)}>Check your connection and try again.</Failure>
      : <Empty className="border"><EmptyHeader><EmptyTitle>This item isn’t on the menu.</EmptyTitle><EmptyDescription>It may have been removed, or the link is incorrect.</EmptyDescription></EmptyHeader></Empty>}
    {backLink}
  </Shell>
}

// Always check the authorization boundary, including on returning to a tab.
// A failed request is not evidence that the visitor is signed out.
function useManager() {
  const [state, setState] = useState<ManagerState>({ status: 'loading' })
  const [lastUser, setLastUser] = useState<Manager | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let controller: AbortController | undefined
    const load = async () => {
      controller?.abort()
      const current = new AbortController()
      controller = current
      try {
        const response = await fetch('/api/manager', { credentials: 'same-origin', cache: 'no-store', signal: current.signal })
        if (current.signal.aborted) return
        if (response.status === 401) { setState({ status: 'anonymous' }); return }
        if (!response.ok) throw new Error('Session request failed')
        const data: { user: Manager } = await response.json()
        if (!current.signal.aborted) {
          setLastUser(data.user)
          setState({ status: 'ready', user: data.user })
        }
      } catch { if (!current.signal.aborted) setState({ status: 'error' }) }
    }
    setState({ status: 'loading' })
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    const interval = window.setInterval(refresh, 60_000)
    return () => {
      controller?.abort()
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      window.clearInterval(interval)
    }
  }, [attempt])
  return {
    state, lastUser,
    retry: () => setAttempt(value => value + 1),
    expire: () => setState({ status: 'anonymous' }),
  }
}

function Login() {
  const { state, retry } = useManager()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const form = new FormData(event.currentTarget)
    submitting.current = true
    setPending(true)
    setError(null)
    setInvalid(false)
    try {
      const result = await authClient.signIn.username({ username: String(form.get('username')).trim(), password: String(form.get('password')) })
      if (result.error) {
        const credentialsError = result.error.status === 400 || result.error.status === 401 || result.error.status === 403
        setInvalid(credentialsError)
        setError(credentialsError ? 'Username or password is incorrect.' : 'Sign-in is unavailable. Please try again.')
      } else navigate('/panel', { replace: true })
    } catch { setError('Could not connect. Check your connection and try again.') }
    finally { submitting.current = false; setPending(false) }
  }
  if (state.status === 'ready') return <Navigate to="/panel" replace />
  return <Shell title="Manager sign-in">
    {state.status === 'loading' ? <p role="status">Checking your session…</p>
      : state.status === 'error' ? <Failure title="Could not check your session" retry={retry}>Check your connection and try again.</Failure>
      : <form onSubmit={signIn} className="w-full max-w-sm" aria-busy={pending}>
        <FieldGroup>
          <Field data-disabled={pending} data-invalid={invalid}>
            <FieldLabel htmlFor="username">Username</FieldLabel>
            <Input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={pending} aria-invalid={invalid} aria-describedby={error ? 'login-error' : undefined} className="h-11" />
          </Field>
          <Field data-disabled={pending} data-invalid={invalid}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input id="password" name="password" type="password" autoComplete="current-password" required disabled={pending} aria-invalid={invalid} aria-describedby={error ? 'login-error' : undefined} className="h-11" />
          </Field>
          {error && <Alert id="login-error" variant="destructive"><AlertTitle>Sign-in failed</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
          <Button size="lg" type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
          <span role="status" className="sr-only">{pending ? 'Signing in…' : ''}</span>
        </FieldGroup>
      </form>}
    <Button asChild variant="outline" size="lg" className="w-fit"><Link to="/">Back to menu</Link></Button>
  </Shell>
}

function Panel() {
  const { state, lastUser, retry, expire } = useManager()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const signingOut = useRef(false)
  const [error, setError] = useState(false)
  async function signOut() {
    if (signingOut.current) return
    signingOut.current = true
    setPending(true)
    setError(false)
    try {
      const result = await authClient.signOut()
      if (result.error) setError(true)
      else navigate('/panel/login', { replace: true })
    } catch { setError(true) }
    finally { signingOut.current = false; setPending(false) }
  }
  if (state.status === 'anonymous' && !lastUser) return <Navigate to="/panel/login" replace />
  return <Shell title="Menu manager">
    {!lastUser
      ? state.status === 'error'
        ? <Failure title="Could not load your panel" retry={retry}>Your session could not be verified. Check your connection and try again.</Failure>
        : <p role="status">Checking your session…</p>
      : <>
        <p className="break-words text-muted-foreground">Signed in as {lastUser.name} ({lastUser.username}).</p>
        {state.status === 'error' && <Failure title="Could not check your session" retry={retry}>Your open draft is still here. Check your connection and try again.</Failure>}
        {state.status === 'loading' && <p role="status">Checking your session…</p>}
        <AdminMenu sessionExpired={state.status === 'anonymous'} onSessionExpired={expire} checkSession={retry} />
      </>}
    {error && <Failure title="Could not sign out">Your session may still be active. Check your connection and try signing out again.</Failure>}
    <div className="flex flex-wrap gap-3">
      <Button asChild variant="outline" size="lg"><Link to="/">View public menu</Link></Button>
      {lastUser && <MenuQrDialog />}
      <Button size="lg" onClick={signOut} disabled={pending}>{pending ? 'Signing out…' : 'Sign out'}</Button>
    </div>
    <span className="sr-only" role="status">{pending ? 'Signing out…' : ''}</span>
  </Shell>
}

export function App() {
  return <Routes>
    <Route path="/" element={<PublicMenu />} />
    <Route path="/menu/:id" element={<MenuItemDetails />} />
    <Route path="/panel/login" element={<Login />} />
    <Route path="/panel" element={<Panel />} />
    <Route path="*" element={<Shell title="Page not found"><p>This page does not exist.</p><Button asChild size="lg" className="w-fit"><Link to="/">Back to menu</Link></Button></Shell>} />
  </Routes>
}
