import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlertCircle, Heart, MapPin, Phone, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { authClient } from '@/lib/auth-client'
import { favoritesStorageKey, pruneFavorites, readFavorites, writeFavorites } from '@/lib/favorites'
import { shopPlace, type ManagedShop, type PublicShop } from '@/lib/shops'
import { ShopBoard } from '@/components/ShopBoard'
import { ShopSwitcher } from '@/components/ShopSwitcher'
import { RoleBadge, ShopMembers } from '@/components/ShopMembers'
import { ShopInfo } from '@/components/ShopInfo'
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
        <h1 className="break-words text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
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

function PublicMenuPage() {
  const { slug = '' } = useParams()
  // Remount per shop so search, favorites, and loading state never leak between shops.
  return <PublicMenu key={slug} slug={slug} />
}

function PublicMenu({ slug }: { slug: string }) {
  const favoritesKey = favoritesStorageKey(slug)
  const [shop, setShop] = useState<PublicShop | null>(null)
  const [missing, setMissing] = useState(false)
  const [items, setItems] = useState<MenuItem[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [storedFavorites] = useState(() => readFavorites(favoritesKey))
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
    setFavoritesUnavailable(!writeFavorites(favoritesKey, favoriteIds))
  }, [favoritesKey, favoriteIds])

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
    const base = `/api/shops/${encodeURIComponent(slug)}`
    const get = (path: string) => fetch(base + path, { signal: controller.signal, cache: 'no-store' })
    void Promise.all([get(''), get('/menu-items')])
      .then(async ([shopResponse, itemsResponse]) => {
        if (shopResponse.status === 404) { if (!controller.signal.aborted) setMissing(true); return }
        if (!shopResponse.ok || !itemsResponse.ok) throw new Error('Menu request failed')
        const shopData: { shop: PublicShop } = await shopResponse.json()
        const itemData: { items: MenuItem[] } = await itemsResponse.json()
        if (!controller.signal.aborted) { setShop(shopData.shop); setItems(itemData.items) }
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [slug, attempt])

  function toggleFavorite(id: string) {
    setFavoriteIds(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (missing) return <Shell title="Shop not found">
    <Empty className="border"><EmptyHeader><EmptyTitle>There is no shop at this address.</EmptyTitle><EmptyDescription>The link may be wrong, or the shop has moved.</EmptyDescription></EmptyHeader></Empty>
    <Button asChild size="lg" className="w-fit"><Link to="/">See all shops</Link></Button>
  </Shell>

  return <Shell title={shop?.name ?? 'Menu'}>
    <div className="flex flex-col gap-1 text-muted-foreground">
      {shop && <ShopContact shop={shop} />}
      <p>Food and drinks. All prices in Myanmar kyat (MMK).</p>
    </div>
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
          {searching
            ? `${visibleItems.length} of ${items.length} ${items.length === 1 ? 'item matches' : 'items match'}`
            : `${items.length} ${items.length === 1 ? 'item' : 'items'}`}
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
          <Card className={cn('relative h-full has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring', favorite && 'ring-2 ring-secondary')}>
            <CardContent><MenuImage key={item.imageUrl} url={item.imageUrl} /></CardContent>
            <CardHeader>
              <CardTitle><h2 className="break-words"><Link to={`/s/${encodeURIComponent(slug)}/menu/${item.id}`} className="outline-none after:absolute after:inset-0 after:content-['']">{item.name}</Link></h2></CardTitle>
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
  const { slug = '', id = '' } = useParams()
  const menuPath = `/s/${encodeURIComponent(slug)}`
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    void fetch(`/api/shops/${encodeURIComponent(slug)}/menu-items/${encodeURIComponent(id)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (controller.signal.aborted) return
        if (response.status === 400 || response.status === 404) { setState({ status: 'missing' }); return }
        if (!response.ok) throw new Error('Item request failed')
        const data: { item: MenuItem } = await response.json()
        if (!controller.signal.aborted) setState({ status: 'ready', item: data.item })
      }).catch(() => { if (!controller.signal.aborted) setState({ status: 'error' }) })
    return () => controller.abort()
  }, [slug, id, attempt])

  const title = state.status === 'ready' ? state.item.name : state.status === 'missing' ? 'Item not found' : 'Menu item'
  return <Shell title={title}>
    <Button asChild variant="outline" size="lg" className="w-fit"><Link to={menuPath}>Back to menu</Link></Button>
    {state.status === 'loading' ? <section aria-busy="true" aria-label="Loading item">
        <p role="status" className="sr-only">Loading item…</p>
        <div className="grid gap-8 md:grid-cols-2" aria-hidden="true">
          <Skeleton className="aspect-[4/3] motion-reduce:animate-none" />
          <Skeleton className="h-40 motion-reduce:animate-none" />
        </div>
      </section>
      : state.status === 'error' ? <Failure title="Could not load this item" retry={() => setAttempt(value => value + 1)}>Check your connection and try again.</Failure>
      : state.status === 'missing' ? <Empty className="border"><EmptyHeader><EmptyTitle>This item isn’t on the menu.</EmptyTitle><EmptyDescription>It may have been removed, or the link may be wrong. Go back to the menu to see what’s available.</EmptyDescription></EmptyHeader></Empty>
      : <article className="grid gap-8 md:grid-cols-2 md:items-start">
        <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10"><MenuImage key={state.item.imageUrl} url={state.item.imageUrl} /></div>
        <div className="flex flex-col gap-4">
          <p className="text-2xl font-semibold text-secondary-foreground">{price.format(state.item.priceMinor)}</p>
          <DietaryBadges item={state.item} />
          {state.item.description && <p className="whitespace-pre-line break-words leading-relaxed text-muted-foreground">{state.item.description}</p>}
        </div>
      </article>}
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
    <p className="text-muted-foreground">New to eMenu? <Link to="/panel/signup" className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">Create a manager account</Link></p>
    <Button asChild variant="outline" size="lg" className="w-fit"><Link to="/">See all shops</Link></Button>
  </Shell>
}

function useManagedShops(enabled: boolean, onUnauthorized: () => void) {
  const [shops, setShops] = useState<ManagedShop[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    setError(false)
    void fetch('/api/manager/shops', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (response.status === 401) { onUnauthorized(); return }
        if (!response.ok) throw new Error('Shops request failed')
        const data: { shops: ManagedShop[] } = await response.json()
        if (!controller.signal.aborted) setShops(data.shops)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
    // Deliberately not keyed on onUnauthorized: refetch only when enabled changes or on retry.
  }, [enabled, attempt])
  return {
    shops, error,
    retry: () => setAttempt(value => value + 1),
    add: (shop: ManagedShop) => setShops(current => [...(current ?? []), shop]),
    replace: (shop: ManagedShop) => setShops(current => current?.map(s => s.id === shop.id ? shop : s) ?? null),
  }
}

type SignupField = 'name' | 'username' | 'password'
const signupFields: SignupField[] = ['name', 'username', 'password']

function validateSignupField(field: SignupField, values: Record<SignupField, string>): string | undefined {
  if (field === 'name') {
    const name = values.name.trim()
    if (!name) return 'Enter your name.'
    if (name.length > 80) return 'Use 80 characters or fewer.'
  }
  if (field === 'username') {
    const username = values.username.trim()
    if (username.length < 3 || username.length > 30 || !/^[a-zA-Z0-9_.@-]+$/.test(username)) return 'Use 3–30 letters, digits, dots, hyphens, underscores, or @.'
  }
  if (field === 'password') {
    if (values.password.length < 8 || values.password.length > 128) return 'Use 8–128 characters.'
    if (values.password.toLowerCase() === values.username.trim().toLowerCase()) return 'Choose a password that is different from your username.'
  }
}

/** Public manager signup. On success the new manager is signed in and lands on the Shop Board. */
function Signup() {
  const { state, retry } = useManager()
  const navigate = useNavigate()
  const [values, setValues] = useState<Record<SignupField, string>>({ name: '', username: '', password: '' })
  const [errors, setErrors] = useState<Partial<Record<SignupField, string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const submitting = useRef(false)
  const form = useRef<HTMLFormElement>(null)

  function change(field: SignupField, value: string) {
    const next = { ...values, [field]: value }
    setValues(next)
    if (errors[field]) setErrors(current => ({ ...current, [field]: validateSignupField(field, next) }))
  }
  function focusFirst(found: Partial<Record<SignupField, string>>) {
    const first = signupFields.find(field => found[field])
    if (first) form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const found = Object.fromEntries(signupFields.map(field => [field, validateSignupField(field, values)])) as Partial<Record<SignupField, string>>
    setErrors(found)
    if (signupFields.some(field => found[field])) { setError('Check the highlighted fields.'); focusFirst(found); return }
    submitting.current = true
    setPending(true)
    setError(null)
    try {
      const response = await fetch('/api/signup', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: values.name.trim(), username: values.username.trim(), password: values.password }),
      })
      if (response.ok) { navigate('/panel', { replace: true }); return }
      const body = await response.json().catch(() => null)
      const fields: Partial<Record<SignupField, string>> = {}
      for (const field of signupFields) if (typeof body?.error?.fields?.[field] === 'string') fields[field] = body.error.fields[field]
      setErrors(fields)
      setError(response.status === 429 ? 'Too many signup attempts from this network. Please try again later.'
        : Object.keys(fields).length ? 'Check the highlighted fields.'
        : 'Could not create your account. Please try again.')
      focusFirst(fields)
    } catch {
      setError('Could not connect. Your entries are kept; check your connection and try again.')
    } finally { submitting.current = false; setPending(false) }
  }

  if (state.status === 'ready') return <Navigate to="/panel" replace />
  const field = (name: SignupField, label: string, hint: string, extra: React.ComponentProps<typeof Input>) => <Field data-disabled={pending} data-invalid={!!errors[name]}>
    <FieldLabel htmlFor={`signup-${name}`}>{label}</FieldLabel>
    {/* readOnly, not disabled, while pending: a disabled input cannot take focus after a server error. */}
    <Input id={`signup-${name}`} name={name} value={values[name]} readOnly={pending} className="h-11"
      aria-invalid={!!errors[name]} aria-describedby={`signup-${name}-hint${errors[name] ? ` signup-${name}-error` : ''}`}
      onChange={event => change(name, event.target.value)}
      onBlur={() => setErrors(current => ({ ...current, [name]: validateSignupField(name, values) }))} {...extra} />
    <FieldDescription id={`signup-${name}-hint`}>{hint}</FieldDescription>
    {errors[name] && <FieldError id={`signup-${name}-error`}>{errors[name]}</FieldError>}
  </Field>

  return <Shell title="Create a manager account">
    {state.status === 'loading' ? <p role="status">Checking your session…</p>
      : state.status === 'error' ? <Failure title="Could not check your session" retry={retry}>Check your connection and try again.</Failure>
      : <form ref={form} onSubmit={submit} noValidate className="w-full max-w-sm" aria-busy={pending}>
        <p className="mb-6 text-muted-foreground">Create an account to add your shops and manage their menus. Customers don’t need an account.</p>
        <FieldGroup>
          {field('name', 'Your name', 'Shown in the panel, e.g. Aung Aung.', { autoComplete: 'name', required: true })}
          {field('username', 'Username', 'You sign in with this. 3–30 letters, digits, dots, hyphens, underscores, or @.', { autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, required: true })}
          <Field data-disabled={pending} data-invalid={!!errors.password}>
            <FieldLabel htmlFor="signup-password">Password</FieldLabel>
            <div className="flex gap-2">
              <Input id="signup-password" name="password" type={showPassword ? 'text' : 'password'} value={values.password} readOnly={pending} className="h-11 min-w-0 flex-1"
                autoComplete="new-password" required aria-invalid={!!errors.password}
                aria-describedby={`signup-password-hint${errors.password ? ' signup-password-error' : ''}`}
                onChange={event => change('password', event.target.value)}
                onBlur={() => setErrors(current => ({ ...current, password: validateSignupField('password', values) }))} />
              <Button type="button" variant="outline" className="h-11 shrink-0" aria-pressed={showPassword} aria-controls="signup-password"
                onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Hide' : 'Show'}</Button>
            </div>
            <FieldDescription id="signup-password-hint">At least 8 characters. Use something you don’t use on other sites.</FieldDescription>
            {errors.password && <FieldError id="signup-password-error">{errors.password}</FieldError>}
          </Field>
          {error && <Alert variant="destructive"><AlertTitle>Could not create account</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
          <Button size="lg" type="submit" disabled={pending}>{pending ? 'Creating account…' : 'Create account'}</Button>
          <span role="status" className="sr-only">{pending ? 'Creating account…' : ''}</span>
        </FieldGroup>
      </form>}
    <p className="text-muted-foreground">Already have an account? <Link to="/panel/login" className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">Sign in</Link></p>
  </Shell>
}

/** /panel is the Shop Board; /panel/shops/:shopId manages one shop's menu. */
function Panel({ view = 'menu' }: { view?: 'menu' | 'info' | 'members' }) {
  const { shopId } = useParams()
  const { state, lastUser, retry, expire } = useManager()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [pending, setPending] = useState(false)
  const signingOut = useRef(false)
  const [error, setError] = useState(false)
  const managed = useManagedShops(lastUser !== null, expire)
  const current = shopId ? managed.shops?.find(shop => shop.id === shopId.toLowerCase()) : undefined
  const createOpen = !shopId && searchParams.get('new') === '1'
  const setCreateOpen = (open: boolean) => setSearchParams(open ? { new: '1' } : {}, { replace: true })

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

  const title = !shopId ? 'Your shops' : current?.name ?? (managed.shops ? 'Shop not found' : 'Menu manager')
  return <Shell title={title}>
    {!lastUser
      ? state.status === 'error'
        ? <Failure title="Could not load your panel" retry={retry}>Your session could not be verified. Check your connection and try again.</Failure>
        : <p role="status">Checking your session…</p>
      : <>
        <p className="break-words text-muted-foreground">Signed in as {lastUser.name} ({lastUser.username}).</p>
        {state.status === 'error' && <Failure title="Could not check your session" retry={retry}>Your open draft is still here. Check your connection and try again.</Failure>}
        {state.status === 'loading' && <p role="status">Checking your session…</p>}
        {!shopId
          ? <ShopBoard shops={managed.shops} error={managed.error} retry={managed.retry} createOpen={createOpen} setCreateOpen={setCreateOpen}
            onCreated={shop => { managed.add(shop); navigate(`/panel/shops/${shop.id}`) }} />
          : managed.error ? <Failure title="Could not load your shops" retry={managed.retry}>Check your connection and try again.</Failure>
          : managed.shops === null ? <p role="status">Loading shop…</p>
          : !current ? <Empty className="border"><EmptyHeader><EmptyTitle>This shop isn’t in your account.</EmptyTitle><EmptyDescription>It may not exist, or you are not a member of it.</EmptyDescription></EmptyHeader>
            <Button asChild size="lg"><Link to="/panel">All shops</Link></Button></Empty>
          : <>
            <div className="flex flex-wrap items-center gap-3">
              <ShopSwitcher shops={managed.shops} current={current} />
              <RoleBadge role={current.role} />
              <Button asChild variant="outline" size="lg"><Link to={`/s/${current.slug}`}>View public menu</Link></Button>
              <MenuQrDialog shopSlug={current.slug} shopName={current.name} />
            </div>
            <nav aria-label="Shop sections" className="flex gap-1 border-b">
              {([['menu', 'Menu', `/panel/shops/${current.id}`], ['info', 'Shop info', `/panel/shops/${current.id}/info`], ['members', 'Members', `/panel/shops/${current.id}/members`]] as const).map(([key, label, to]) =>
                <Link key={key} to={to} aria-current={view === key ? 'page' : undefined}
                  className={cn('-mb-px border-b-2 px-4 py-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring',
                    view === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground')}>{label}</Link>)}
            </nav>
            {view === 'info'
              ? <ShopInfo key={current.id} shop={current} onSaved={managed.replace} />
              : view === 'members'
              ? <ShopMembers key={current.id} shop={current} currentUserId={lastUser.id}
                onLeft={() => { managed.retry(); navigate('/panel', { replace: true }) }} onOwnRoleChanged={managed.retry} />
              : <AdminMenu key={current.id} shopId={current.id} sessionExpired={state.status === 'anonymous'} onSessionExpired={expire} checkSession={retry} />}
          </>}
      </>}
    {error && <Failure title="Could not sign out">Your session may still be active. Check your connection and try signing out again.</Failure>}
    <div className="flex flex-wrap gap-3">
      {shopId && <Button asChild variant="outline" size="lg"><Link to="/panel">All shops</Link></Button>}
      <Button size="lg" onClick={signOut} disabled={pending}>{pending ? 'Signing out…' : 'Sign out'}</Button>
    </div>
    <span className="sr-only" role="status">{pending ? 'Signing out…' : ''}</span>
  </Shell>
}

/** Public directory at /: every shop links to its own menu. */
function ShopDirectory() {
  const [shops, setShops] = useState<PublicShop[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    setShops(null)
    void fetch('/api/shops', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Shops request failed')
        const data: { shops: PublicShop[] } = await response.json()
        if (!controller.signal.aborted) setShops(data.shops)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [attempt])
  return <Shell title="Shops">
    <p className="text-muted-foreground">Choose a shop to see its menu.</p>
    {error ? <Failure title="Could not load shops" retry={() => setAttempt(value => value + 1)}>Check your connection and try again.</Failure>
      : shops === null ? <section aria-busy="true" aria-label="Loading shops"><p role="status" className="sr-only">Loading shops…</p>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">{[0, 1, 2].map(key => <Skeleton key={key} className="h-28 motion-reduce:animate-none" />)}</div></section>
      : shops.length === 0 ? <Empty className="border"><EmptyHeader><EmptyTitle>No shops yet.</EmptyTitle><EmptyDescription>Please check back later.</EmptyDescription></EmptyHeader></Empty>
      : <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{shops.map(shop => <li key={shop.slug} className="min-w-0">
        <Card className="relative h-full transition-shadow hover:shadow-md has-[a:focus-visible]:ring-[3px] has-[a:focus-visible]:ring-ring motion-reduce:transition-none">
          <CardHeader>
            <CardTitle><h2 className="break-words">
              <Link to={`/s/${shop.slug}`} className="outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-['']">{shop.name}</Link>
            </h2></CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">{shopPlace(shop) ?? 'View menu'}</CardContent>
        </Card>
      </li>)}</ul>}
  </Shell>
}

function ShopContact({ shop }: { shop: PublicShop }) {
  const address = [shop.addressLine, shopPlace(shop)].filter(Boolean).join(', ')
  if (!address && !shop.phone) return null
  return <p className="flex flex-wrap gap-x-4 gap-y-1 break-words">
    {address && <span className="flex items-start gap-1.5"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{address}</span>}
    {shop.phone && <a href={`tel:${shop.phone}`} className="flex items-center gap-1.5 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"><Phone className="size-4" aria-hidden="true" />{shop.phone}</a>}
  </p>
}

export function App() {
  return <Routes>
    <Route path="/" element={<ShopDirectory />} />
    <Route path="/s/:slug" element={<PublicMenuPage />} />
    <Route path="/s/:slug/menu/:id" element={<MenuItemDetails />} />
    <Route path="/panel/login" element={<Login />} />
    <Route path="/panel/signup" element={<Signup />} />
    <Route path="/panel" element={<Panel />} />
    <Route path="/panel/shops/:shopId" element={<Panel />} />
    <Route path="/panel/shops/:shopId/info" element={<Panel view="info" />} />
    <Route path="/panel/shops/:shopId/members" element={<Panel view="members" />} />
    <Route path="*" element={<Shell title="Page not found"><p>This page does not exist.</p><Button asChild size="lg" className="w-fit"><Link to="/">See all shops</Link></Button></Shell>} />
  </Routes>
}
