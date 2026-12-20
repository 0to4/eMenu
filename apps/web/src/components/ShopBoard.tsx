import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ExternalLink, LoaderCircle, MapPin, Plus, Store } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { RoleBadge } from '@/components/ShopMembers'
import { normalizePhone, shopPlace, slugify, slugPattern, type ManagedShop } from '@/lib/shops'

type Draft = { name: string; slug: string; phone: string; addressLine: string; township: string; region: string }
type FieldName = keyof Draft
const fieldOrder: FieldName[] = ['name', 'slug', 'phone', 'addressLine', 'township', 'region']
const empty: Draft = { name: '', slug: '', phone: '', addressLine: '', township: '', region: '' }

function validate(field: FieldName, draft: Draft): string | undefined {
  const value = draft[field].trim()
  if (field === 'name') {
    if (!value) return 'Enter the shop name.'
    if (value.length > 120) return 'Use 120 characters or fewer.'
  }
  if (field === 'slug') {
    if (value.length < 3 || value.length > 60 || !slugPattern.test(value)) return 'Use 3–60 lowercase letters, digits, and single hyphens, e.g. golden-bowl.'
  }
  if (field === 'phone' && value) {
    const phone = normalizePhone(value)
    if (!phone || !/^\+[1-9][0-9]{6,14}$/.test(phone)) return 'Enter a phone number such as 09 123 456 789 or +959123456789.'
  }
  if (field === 'addressLine' && value.length > 300) return 'Use 300 characters or fewer.'
  if ((field === 'township' || field === 'region') && value.length > 80) return 'Use 80 characters or fewer.'
}

function CreateShopDialog({ open, onOpenChange, onCreated }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (shop: ManagedShop) => void
}) {
  const [draft, setDraft] = useState<Draft>(empty)
  const [slugEdited, setSlugEdited] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const form = useRef<HTMLFormElement>(null)

  function reset() { setDraft(empty); setSlugEdited(false); setErrors({}); setError(null) }
  function change(field: FieldName, value: string) {
    setDraft(current => {
      const next = { ...current, [field]: value }
      // The web address follows the name until the manager edits it.
      if (field === 'name' && !slugEdited) next.slug = slugify(value)
      if (errors[field]) setErrors(e => ({ ...e, [field]: validate(field, next) }))
      return next
    })
    if (field === 'slug') setSlugEdited(true)
  }
  function focusFirst(fields: Partial<Record<FieldName, string>>) {
    const first = fieldOrder.find(field => fields[field])
    if (first) form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const next = Object.fromEntries(fieldOrder.map(field => [field, validate(field, draft)])) as Partial<Record<FieldName, string>>
    setErrors(next)
    if (fieldOrder.some(field => next[field])) { setError('Check the highlighted fields.'); focusFirst(next); return }
    busy.current = true
    setPending(true)
    setError(null)
    try {
      const response = await fetch('/api/manager/shops', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: draft.name.trim(), slug: draft.slug.trim(), phone: normalizePhone(draft.phone),
          addressLine: draft.addressLine.trim() || null, township: draft.township.trim() || null, region: draft.region.trim() || null,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        const fields: Partial<Record<FieldName, string>> = {}
        for (const field of fieldOrder) if (typeof body?.error?.fields?.[field] === 'string') fields[field] = body.error.fields[field]
        setErrors(fields)
        setError(response.status === 401 ? 'Your session expired. Sign in again, then create the shop.' : body?.error?.message ?? 'Could not create the shop. Please try again.')
        focusFirst(fields)
        return
      }
      reset()
      onCreated(body.shop as ManagedShop)
    } catch {
      setError('Could not reach the server. Your entries are kept; check your connection and try again.')
    } finally { busy.current = false; setPending(false) }
  }

  const input = (field: FieldName, label: string, hint: string, extra: React.ComponentProps<typeof Input> = {}) => <Field data-invalid={!!errors[field]}>
    <FieldLabel htmlFor={`shop-${field}`}>{label}</FieldLabel>
    <Input id={`shop-${field}`} name={field} value={draft[field]} readOnly={pending} className="min-h-11"
      aria-invalid={!!errors[field]} aria-describedby={`shop-${field}-hint${errors[field] ? ` shop-${field}-error` : ''}`}
      onChange={event => change(field, event.target.value)}
      onBlur={() => setErrors(e => ({ ...e, [field]: validate(field, draft) }))} {...extra} />
    <FieldDescription id={`shop-${field}-hint`}>{hint}</FieldDescription>
    {errors[field] && <FieldError id={`shop-${field}-error`}>{errors[field]}</FieldError>}
  </Field>

  return <Dialog open={open} onOpenChange={next => { if (!busy.current) onOpenChange(next) }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg motion-reduce:animate-none" onInteractOutside={event => event.preventDefault()}>
      <DialogHeader>
        <DialogTitle>New shop</DialogTitle>
        <DialogDescription>Each shop has its own menu and its own public page.</DialogDescription>
      </DialogHeader>
      <form ref={form} onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-5" aria-busy={pending}>
        <FieldGroup>
          {input('name', 'Shop name', '1–120 characters.', { autoComplete: 'organization', required: true })}
          {input('slug', 'Web address', `Customers open /s/${draft.slug.trim() || 'your-shop'}. Lowercase letters, digits and hyphens; it cannot be changed later.`, { autoCapitalize: 'none', spellCheck: false, required: true })}
          {input('phone', 'Phone (optional)', 'For example 09 123 456 789.', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
          {input('addressLine', 'Address (optional)', 'Street, building, ward.', { autoComplete: 'street-address' })}
          <div className="grid gap-5 sm:grid-cols-2">
            {input('township', 'Township (optional)', 'e.g. Sanchaung')}
            {input('region', 'Region or state (optional)', 'e.g. Yangon')}
          </div>
        </FieldGroup>
        {error && <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not create shop</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        <span role="status" className="sr-only">{pending ? 'Creating shop…' : ''}</span>
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" className="min-h-11" aria-disabled={pending}>{pending && <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />}{pending ? 'Creating…' : 'Create shop'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

export function ShopBoard({ shops, error, retry, createOpen, setCreateOpen, onCreated }: {
  shops: ManagedShop[] | null
  error: boolean
  retry: () => void
  createOpen: boolean
  setCreateOpen: (open: boolean) => void
  onCreated: (shop: ManagedShop) => void
}) {
  const plusCard = <li className="min-w-0">
    <button type="button" onClick={() => setCreateOpen(true)}
      className="flex h-full min-h-48 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-card/50 p-6 text-muted-foreground transition-colors hover:border-primary hover:bg-accent hover:text-primary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none">
      <span className="flex size-12 items-center justify-center rounded-full border-2 border-current"><Plus className="size-6" aria-hidden="true" /></span>
      <span className="font-medium">New shop</span>
      <span className="text-sm">Add another restaurant or branch</span>
    </button>
  </li>

  return <section className="flex min-w-0 flex-col gap-5" aria-labelledby="shop-board-heading">
    <div className="flex flex-col gap-1">
      <h2 id="shop-board-heading" className="text-2xl font-semibold tracking-tight">Shop board{shops ? ` (${shops.length})` : ''}</h2>
      <p className="text-sm text-muted-foreground">Open a shop to manage its menu, or add a new one.</p>
    </div>
    {error ? <div className="flex flex-col items-start gap-3">
      <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not load your shops</AlertTitle><AlertDescription>Check your connection, then try again.</AlertDescription></Alert>
      <Button variant="outline" className="min-h-11" onClick={retry}>Try again</Button>
    </div>
      : shops === null ? <div aria-busy="true" aria-label="Loading shops"><p className="sr-only" role="status">Loading shops…</p>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">{[0, 1, 2].map(key => <Skeleton key={key} className="h-48 motion-reduce:animate-none" />)}</div></div>
      : <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shops.map(shop => {
          const place = shopPlace(shop)
          return <li key={shop.id} className="min-w-0">
            <Card className="h-full transition-colors hover:bg-card-hover motion-reduce:transition-none">
              <CardHeader>
                <CardTitle className="flex items-start gap-2"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-primary" aria-hidden="true"><Store className="size-5" /></span><h3 className="min-w-0 break-words">{shop.name}</h3></CardTitle>
                <CardDescription className="flex flex-wrap items-center gap-2"><span className="break-all">/s/{shop.slug}</span><RoleBadge role={shop.role} /></CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-1 text-sm text-muted-foreground">
                {place && <p className="flex items-start gap-1.5 break-words"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{place}</p>}
                <p>{shop.itemCount === 1 ? '1 menu item' : `${shop.itemCount} menu items`}</p>
              </CardContent>
              <CardFooter className="mt-auto flex flex-wrap gap-2">
                <Button asChild className="min-h-11 flex-1"><Link to={`/panel/shops/${shop.id}`} aria-label={`Manage ${shop.name}`}>Manage menu</Link></Button>
                <Button asChild variant="outline" className="min-h-11 bg-background"><Link to={`/s/${shop.slug}`} aria-label={`View ${shop.name} public menu`}><ExternalLink data-icon="inline-start" />View</Link></Button>
              </CardFooter>
            </Card>
          </li>
        })}
        {plusCard}
      </ul>}
    <CreateShopDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={onCreated} />
  </section>
}
