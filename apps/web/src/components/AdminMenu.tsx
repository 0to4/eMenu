import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, ImageOff, ImageUp, LoaderCircle, Pencil, Plus, Trash2, WifiOff } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { DietaryBadges, spiceLabels, type Dietary } from '@/components/DietaryBadges'

export type MenuItem = {
  id: string
  name: string
  description: string | null
  priceMinor: number
  imageUrl: string | null
  createdAt: string
  updatedAt: string
} & Dietary

type Draft = { name: string; description: string; priceMinor: string; imageUrl: string }
type FieldName = keyof Draft
type FieldErrors = Partial<Record<FieldName, string>>
type SessionProps = { sessionExpired: boolean; onSessionExpired: () => void; checkSession: () => void }
const itemsUrl = (shopId: string) => `/api/manager/shops/${encodeURIComponent(shopId)}/menu-items`
const fields: FieldName[] = ['name', 'description', 'priceMinor', 'imageUrl']
const price = new Intl.NumberFormat('en-MM', {
  style: 'currency', currency: 'MMK', currencyDisplay: 'code',
  minimumFractionDigits: 0, maximumFractionDigits: 0,
})

function validate(field: FieldName, raw: string): string | undefined {
  const value = raw.trim()
  if (field === 'name') {
    if (!value) return 'Enter an item name.'
    if (value.length > 120) return 'Use 120 characters or fewer.'
  }
  if (field === 'description' && value.length > 2000) return 'Use 2,000 characters or fewer.'
  if (field === 'priceMinor') {
    if (!/^[0-9]+$/.test(value)) return 'Enter whole kyat using digits only, with no decimals or separators.'
    if (!Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) return 'Enter an amount from 0 to 2,147,483,647 kyat.'
  }
  if (field === 'imageUrl' && value) {
    if (value.length > 2048) return 'Use a URL of 2,048 characters or fewer.'
    if (value.startsWith('/api/images/')) {
      try {
        const filename = decodeURIComponent(value.slice('/api/images/'.length))
        if (/[\/\\\0?#]/.test(filename) || filename.startsWith('.') || !/\.(jpe?g|png|webp|gif|avif)$/i.test(filename)) {
          return 'Use a local image path such as /api/images/images.jpeg.'
        }
        return
      } catch { return 'Use a valid local image path such as /api/images/images.jpeg.' }
    }
    try {
      const url = new URL(value)
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error('Invalid URL')
    } catch { return 'Enter an HTTPS URL without credentials or a local /api/images/ path.' }
  }
}

class MenuApiError extends Error {
  constructor(readonly status: number, message: string, readonly fields: FieldErrors = {}) { super(message) }
}

async function requireSuccess(response: Response): Promise<Response> {
  if (response.ok) return response
  let message = 'The request could not be completed. Please try again.'
  const errors: FieldErrors = {}
  try {
    const body = await response.json()
    if (typeof body.error?.message === 'string') message = body.error.message
    for (const field of fields) {
      if (typeof body.error?.fields?.[field] === 'string') errors[field] = body.error.fields[field]
    }
  } catch { /* Non-JSON service errors still leave the current draft intact. */ }
  throw new MenuApiError(response.status, message, errors)
}

function SessionNotice({ checkSession }: Pick<SessionProps, 'checkSession'>) {
  return <Alert>
    <AlertCircle />
    <AlertTitle>Sign in again to continue</AlertTitle>
    <AlertDescription>
      <p>Your session expired. Any open draft stays in this tab. Sign in in a new tab, then return here and retry explicitly.</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="min-h-11"><a href="/panel/login" target="_blank" rel="noopener noreferrer">Sign in in a new tab</a></Button>
        <Button variant="outline" className="min-h-11" onClick={checkSession}>Check session</Button>
      </div>
    </AlertDescription>
  </Alert>
}

function Thumbnail({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false)
  return <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-card-inset sm:size-24">
    {url && !failed ? <img src={url} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailed(true)} />
      : <span className="flex flex-col items-center gap-1 text-muted-foreground"><ImageOff className="size-5" aria-hidden="true" /><span className="text-xs">No image</span></span>}
  </div>
}

const uploadTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024

/** Uploads a photo through the API into the public Neon bucket `menu` and hands back its public URL. */
function PhotoUpload({ shopId, disabled, imageUrl, onUploaded }: { shopId: string; disabled: boolean; imageUrl: string; onUploaded: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<{ status: 'idle' } | { status: 'uploading'; name: string } | { status: 'error'; message: string } | { status: 'done'; name: string }>({ status: 'idle' })
  async function upload(file: File) {
    if (!uploadTypes.includes(file.type)) { setState({ status: 'error', message: 'Choose a JPEG, PNG, WebP, GIF, or AVIF image.' }); return }
    if (file.size > MAX_UPLOAD_BYTES) { setState({ status: 'error', message: 'This photo is larger than 4 MB. Choose a smaller one.' }); return }
    setState({ status: 'uploading', name: file.name })
    try {
      const response = await fetch(`/api/manager/shops/${encodeURIComponent(shopId)}/images`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file,
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) { setState({ status: 'error', message: body?.error?.message ?? 'Upload failed. Please try again.' }); return }
      onUploaded(body.url as string)
      setState({ status: 'done', name: file.name })
    } catch { setState({ status: 'error', message: 'Could not reach the server. Check your connection and try again.' }) }
    finally { if (input.current) input.current.value = '' }
  }
  const uploading = state.status === 'uploading'
  return <div className="flex flex-col gap-2">
    <div className="flex items-center gap-3">
      {imageUrl && <img src={imageUrl} alt="" className="size-16 shrink-0 rounded-lg bg-card-inset object-cover" />}
      <input ref={input} id="item-photo" type="file" accept={uploadTypes.join(',')} className="sr-only" disabled={disabled || uploading}
        aria-describedby="item-photo-status" onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file) }} />
      <Button type="button" variant="outline" className="min-h-11" disabled={disabled || uploading} aria-busy={uploading} onClick={() => input.current?.click()}>
        {uploading ? <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" /> : <ImageUp data-icon="inline-start" />}
        {uploading ? 'Uploading…' : imageUrl ? 'Replace photo' : 'Upload photo'}
      </Button>
    </div>
    <p id="item-photo-status" role="status" className={state.status === 'error' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
      {state.status === 'uploading' ? `Uploading ${state.name}…` : state.status === 'done' ? `Uploaded ${state.name}. Save the item to keep it.` : state.status === 'error' ? state.message : ''}
    </p>
  </div>
}

function ItemEditor({ shopId, item, online, session, onSaved, onClose, restoreFocus }: {
  shopId: string
  item: MenuItem | null
  online: boolean
  session: SessionProps
  onSaved: (item: MenuItem) => void
  onClose: () => void
  restoreFocus: () => void
}) {
  const [draft, setDraft] = useState<Draft>({ name: item?.name ?? '', description: item?.description ?? '', priceMinor: item ? String(item.priceMinor) : '', imageUrl: item?.imageUrl ?? '' })
  const [diet, setDiet] = useState<Dietary>({
    isHalal: item?.isHalal ?? false, isVegetarian: item?.isVegetarian ?? false,
    isVegan: item?.isVegan ?? false, spiceLevel: item?.spiceLevel ?? 0,
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [checked, setChecked] = useState<Partial<Record<FieldName, boolean>>>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState<MenuItem | null>(null)
  const busy = useRef(false)
  const erroredFields = useRef(new Set<FieldName>())
  const form = useRef<HTMLFormElement>(null)
  const doneButton = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (saved) doneButton.current?.focus() }, [saved])

  function check(field: FieldName, value: string) {
    const message = validate(field, value)
    if (message) erroredFields.current.add(field)
    setChecked(current => ({ ...current, [field]: true }))
    setErrors(current => ({ ...current, [field]: message }))
  }
  function change(field: FieldName, value: string) {
    setDraft(current => ({ ...current, [field]: value }))
    if (erroredFields.current.has(field)) check(field, value)
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const nextErrors: FieldErrors = {}
    for (const field of fields) {
      const message = validate(field, draft[field])
      if (message) {
        nextErrors[field] = message
        erroredFields.current.add(field)
      }
    }
    setErrors(nextErrors)
    setChecked(Object.fromEntries(fields.map(field => [field, true])))
    const firstError = fields.find(field => nextErrors[field])
    if (firstError) {
      setError('Check the highlighted fields before saving.')
      form.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${firstError}"]`)?.focus()
      return
    }
    if (!online) { setError('You are offline. Your draft is still here. Reconnect, then save again.'); return }
    if (session.sessionExpired) { setError('Sign in again, then return here and save your draft.'); return }
    busy.current = true
    setPending(true)
    setError(null)
    try {
      const response = await requireSuccess(await fetch(item ? `${itemsUrl(shopId)}/${encodeURIComponent(item.id)}` : itemsUrl(shopId), {
        method: item ? 'PATCH' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: draft.name.trim(), description: draft.description.trim() || null, priceMinor: Number(draft.priceMinor.trim()), imageUrl: draft.imageUrl.trim() || null, ...diet }),
      }))
      const data: { item: MenuItem } = await response.json()
      onSaved(data.item)
      setSaved(data.item)
    } catch (failure) {
      if (failure instanceof MenuApiError) {
        if (failure.status === 401) session.onSessionExpired()
        setErrors(failure.fields)
        for (const field of fields) if (failure.fields[field]) erroredFields.current.add(field)
        setError(failure.status === 401 ? 'Your session expired. Your draft has been kept.' : failure.message)
        const first = fields.find(field => failure.fields[field])
        if (first) form.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${first}"]`)?.focus()
      } else setError('Could not confirm the save. Your draft is still here. Check your connection and the menu before retrying; the request may have reached the server.')
    } finally { busy.current = false; setPending(false) }
  }
  const control = (field: FieldName) => ({
    id: `item-${field}`, name: field, value: draft[field], readOnly: pending,
    'aria-invalid': !!errors[field], 'aria-describedby': `item-${field}-hint${errors[field] ? ` item-${field}-error` : ''}`,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(field, event.target.value),
    onBlur: () => check(field, draft[field]),
  })
  function feedback(field: FieldName) {
    return errors[field] ? <FieldError id={`item-${field}-error`}><span className="flex items-start gap-2"><AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{errors[field]}</span></FieldError>
      : checked[field] ? <p className="flex items-center gap-1 text-xs text-primary"><CheckCircle2 className="size-3" aria-hidden="true" />{draft[field].trim() ? 'Looks good' : 'Optional; left blank'}</p> : null
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy.current) onClose() }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg motion-reduce:animate-none" showCloseButton={!pending} onCloseAutoFocus={event => { event.preventDefault(); restoreFocus() }} onInteractOutside={event => event.preventDefault()}>
      <DialogHeader>
        <DialogTitle>{saved ? 'Item saved' : item ? 'Edit item' : 'Add item'}</DialogTitle>
        <DialogDescription>{saved ? 'The menu has been updated.' : 'Save to update the public menu. All prices are in whole Myanmar kyat (MMK).'}</DialogDescription>
      </DialogHeader>
      {saved ? <>
        <Alert role="status"><CheckCircle2 /><AlertTitle className="break-words">Saved “{saved.name}”</AlertTitle><AlertDescription>{price.format(saved.priceMinor)}. This item is now on the menu.</AlertDescription></Alert>
        <DialogFooter><Button ref={doneButton} className="min-h-11" onClick={onClose}>Done</Button></DialogFooter>
      </> : <form ref={form} onSubmit={save} noValidate className="flex min-w-0 flex-col gap-5" aria-busy={pending}>
        {!online && <Alert><WifiOff /><AlertTitle>You are offline</AlertTitle><AlertDescription>Your draft stays here. Reconnect and save explicitly; nothing will be sent automatically.</AlertDescription></Alert>}
        {session.sessionExpired && <SessionNotice checkSession={session.checkSession} />}
        <FieldGroup>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="item-name">Name</FieldLabel>
            <Input {...control('name')} autoComplete="off" className="min-h-11" required />
            <FieldDescription id="item-name-hint">1–120 characters.</FieldDescription>{feedback('name')}
          </Field>
          <Field data-invalid={!!errors.description}>
            <FieldLabel htmlFor="item-description">Description (optional)</FieldLabel>
            <Textarea {...control('description')} rows={3} className="max-h-48 resize-y" />
            <FieldDescription id="item-description-hint">Up to 2,000 characters. Leave blank to remove the description.</FieldDescription>{feedback('description')}
          </Field>
          <Field data-invalid={!!errors.priceMinor}>
            <FieldLabel htmlFor="item-priceMinor">Price (MMK)</FieldLabel>
            <Input {...control('priceMinor')} inputMode="numeric" autoComplete="off" className="min-h-11" required />
            <FieldDescription id="item-priceMinor-hint">Whole kyat only, from 0 to 2,147,483,647. For example: 1200.</FieldDescription>{feedback('priceMinor')}
          </Field>
          <Field data-invalid={!!errors.imageUrl}>
            <FieldLabel htmlFor="item-imageUrl">Photo (optional)</FieldLabel>
            <PhotoUpload shopId={shopId} disabled={pending} imageUrl={draft.imageUrl.trim()} onUploaded={url => { change('imageUrl', url); check('imageUrl', url) }} />
            <Input {...control('imageUrl')} autoComplete="off" autoCapitalize="none" spellCheck={false} className="min-h-11" aria-label="Image URL" />
            <FieldDescription id="item-imageUrl-hint">Upload a photo (JPEG, PNG, WebP, GIF or AVIF, up to 4 MB), or paste an HTTPS image URL. Leave blank to remove the image.</FieldDescription>{feedback('imageUrl')}
          </Field>
          <FieldSet>
            <FieldLegend variant="label">Dietary information (optional)</FieldLegend>
            <FieldDescription>Customers rely on these labels. Mark only what you are sure of; unmarked labels are not shown.</FieldDescription>
            <FieldGroup className="gap-3">
              <Field orientation="horizontal">
                <Checkbox id="item-isHalal" checked={diet.isHalal} disabled={pending} aria-describedby="item-isHalal-hint"
                  onCheckedChange={value => setDiet(current => ({ ...current, isHalal: value === true }))} />
                <div className="flex flex-col gap-1">
                  <FieldLabel htmlFor="item-isHalal">Halal</FieldLabel>
                  <FieldDescription id="item-isHalal-hint">Only if the ingredients and preparation are halal.</FieldDescription>
                </div>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="item-isVegetarian" checked={diet.isVegetarian} disabled={pending}
                  onCheckedChange={value => setDiet(current => ({ ...current, isVegetarian: value === true, isVegan: value === true && current.isVegan }))} />
                <FieldLabel htmlFor="item-isVegetarian">Vegetarian</FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="item-isVegan" checked={diet.isVegan} disabled={pending} aria-describedby="item-isVegan-hint"
                  onCheckedChange={value => setDiet(current => ({ ...current, isVegan: value === true, isVegetarian: value === true || current.isVegetarian }))} />
                <div className="flex flex-col gap-1">
                  <FieldLabel htmlFor="item-isVegan">Vegan</FieldLabel>
                  <FieldDescription id="item-isVegan-hint">No meat, fish, egg, dairy or fish sauce. Also marks the item vegetarian.</FieldDescription>
                </div>
              </Field>
            </FieldGroup>
          </FieldSet>
          <FieldSet>
            <FieldLegend variant="label">Spice level</FieldLegend>
            <RadioGroup value={String(diet.spiceLevel)} disabled={pending} className="grid-cols-2 sm:grid-cols-4"
              onValueChange={value => setDiet(current => ({ ...current, spiceLevel: Number(value) }))}>
              {spiceLabels.map((label, level) => <Field key={label} orientation="horizontal">
                <RadioGroupItem id={`item-spice-${level}`} value={String(level)} />
                <FieldLabel htmlFor={`item-spice-${level}`} className="font-normal">{label}</FieldLabel>
              </Field>)}
            </RadioGroup>
          </FieldSet>
        </FieldGroup>
        {error && <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not save item</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        <span role="status" className="sr-only">{pending ? 'Saving item…' : ''}</span>
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" className="min-h-11" aria-disabled={pending} aria-busy={pending}>{pending && <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />}{pending ? 'Saving…' : item ? 'Save changes' : 'Save item'}</Button>
        </DialogFooter>
      </form>}
    </DialogContent>
  </Dialog>
}

function DeleteItem({ shopId, item, online, session, onDeleted, onClose, restoreFocus }: {
  shopId: string; item: MenuItem; online: boolean; session: SessionProps; onDeleted: () => void; onClose: () => void; restoreFocus: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  async function remove() {
    if (busy.current) return
    if (!online) { setError('You are offline. Reconnect, then confirm deletion again.'); return }
    if (session.sessionExpired) { setError('Sign in again before deleting this item.'); return }
    busy.current = true
    setPending(true)
    setError(null)
    try {
      const response = await requireSuccess(await fetch(`${itemsUrl(shopId)}/${encodeURIComponent(item.id)}`, { method: 'DELETE', credentials: 'same-origin' }))
      if (response.status !== 204) throw new Error('Deletion was not confirmed')
      onDeleted()
    } catch (failure) {
      if (failure instanceof MenuApiError && failure.status === 401) session.onSessionExpired()
      setError(failure instanceof MenuApiError ? failure.status === 401 ? 'Your session expired. Sign in again to continue.' : failure.message : 'Could not confirm deletion. Check your connection and the menu before retrying; the request may have reached the server.')
    } finally { busy.current = false; setPending(false) }
  }
  return <AlertDialog open onOpenChange={open => { if (!open && !busy.current) onClose() }}>
    <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto motion-reduce:animate-none" onCloseAutoFocus={event => { event.preventDefault(); restoreFocus() }} aria-busy={pending}>
      <AlertDialogHeader>
        <AlertDialogTitle className="break-words">Delete “{item.name}”?</AlertDialogTitle>
        <AlertDialogDescription>This permanently removes the item from the public menu. This cannot be undone.</AlertDialogDescription>
      </AlertDialogHeader>
      {!online && <Alert><WifiOff /><AlertTitle>You are offline</AlertTitle><AlertDescription>No deletion will be sent automatically when you reconnect.</AlertDescription></Alert>}
      {session.sessionExpired && <SessionNotice checkSession={session.checkSession} />}
      {error && <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not delete item</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      <p role="status" className="sr-only">{pending ? 'Deleting item…' : ''}</p>
      <AlertDialogFooter className="sm:justify-between">
        <AlertDialogAction variant="destructive" className="min-h-11" aria-disabled={pending} aria-busy={pending} onClick={event => { event.preventDefault(); void remove() }}>{pending ? <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" /> : <Trash2 data-icon="inline-start" />}{pending ? 'Deleting…' : 'Delete item'}</AlertDialogAction>
        <AlertDialogCancel className="min-h-11" disabled={pending}>Cancel</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}

export function AdminMenu({ shopId, ...session }: SessionProps & { shopId: string }) {
  const [items, setItems] = useState<MenuItem[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [editor, setEditor] = useState<{ item: MenuItem | null } | null>(null)
  const [deleting, setDeleting] = useState<MenuItem | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const actionTrigger = useRef<HTMLElement | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoadError(false)
    void fetch(itemsUrl(shopId), { credentials: 'same-origin', signal: controller.signal, cache: 'no-store' })
      .then(requireSuccess)
      .then(async response => {
        const data: { items: MenuItem[] } = await response.json()
        if (!controller.signal.aborted) setItems(data.items)
      }).catch(() => { if (!controller.signal.aborted) setLoadError(true) })
    return () => controller.abort()
  }, [shopId, attempt])
  function restoreFocus() {
    if (actionTrigger.current?.isConnected) actionTrigger.current.focus()
    else addButton.current?.focus()
  }
  function add(trigger: HTMLElement) { actionTrigger.current = trigger; setEditor({ item: null }); setNotice(null) }
  return <section className="flex min-w-0 flex-col gap-5" aria-labelledby="manager-items-heading">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-1"><h2 id="manager-items-heading" className="text-2xl font-semibold tracking-tight">Menu items{items !== null ? ` (${items.length})` : ''}</h2><p className="text-sm text-muted-foreground">Manage the food and drinks on this shop’s public menu.</p></div>
      {items !== null && <Button ref={addButton} className="min-h-11" onClick={event => add(event.currentTarget)}><Plus data-icon="inline-start" />Add item</Button>}
    </div>
    {!online && <Alert><WifiOff /><AlertTitle>You are offline</AlertTitle><AlertDescription>Menu changes cannot be sent. Any open draft stays in this tab. Reconnect and retry explicitly.</AlertDescription></Alert>}
    {session.sessionExpired && <SessionNotice checkSession={session.checkSession} />}
    {notice && <Alert role="status"><CheckCircle2 /><AlertTitle className="break-words">{notice}</AlertTitle></Alert>}
    {loadError ? <div className="flex flex-col items-start gap-3"><Alert variant="destructive"><AlertCircle /><AlertTitle>Could not load menu items</AlertTitle><AlertDescription>Check your connection, then try again.</AlertDescription></Alert><Button variant="outline" className="min-h-11" onClick={() => setAttempt(current => current + 1)}>Try again</Button></div>
      : items === null ? <div aria-busy="true" aria-label="Loading menu items"><p className="sr-only" role="status">Loading menu items…</p><div className="flex flex-col gap-3" aria-hidden="true">{[0, 1, 2].map(key => <Skeleton key={key} className="h-32 motion-reduce:animate-none" />)}</div></div>
      : items.length === 0 ? <Empty className="bg-card"><EmptyHeader><EmptyTitle>No menu items yet</EmptyTitle><EmptyDescription>Add your first item to make it visible on the public menu.</EmptyDescription></EmptyHeader><EmptyContent><Button className="min-h-11" onClick={event => add(event.currentTarget)}><Plus data-icon="inline-start" />Add item</Button></EmptyContent></Empty>
      : <ul className="flex flex-col gap-2">{items.map(item => <li key={item.id} className="flex min-w-0 flex-col gap-4 rounded-2xl bg-card p-4 sm:flex-row sm:items-start sm:p-5">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <Thumbnail key={item.imageUrl} url={item.imageUrl} />
          <div className="flex min-w-0 flex-1 flex-col gap-1"><h3 className="break-words font-semibold">{item.name}</h3><p className="font-medium text-secondary-foreground">{price.format(item.priceMinor)}</p><DietaryBadges item={item} />{item.description && <p className="whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">{item.description}</p>}</div>
        </div>
        <div className="flex shrink-0 gap-2 sm:ml-auto"><Button variant="outline" className="min-h-11 flex-1 sm:flex-none" aria-label={`Edit ${item.name}`} onClick={event => { actionTrigger.current = event.currentTarget; setEditor({ item }); setNotice(null) }}><Pencil data-icon="inline-start" />Edit</Button><Button variant="outline" className="min-h-11 flex-1 sm:flex-none" aria-label={`Delete ${item.name}`} onClick={event => { actionTrigger.current = event.currentTarget; setDeleting(item); setNotice(null) }}><Trash2 data-icon="inline-start" />Delete</Button></div>
      </li>)}</ul>}
    {editor && <ItemEditor shopId={shopId} item={editor.item} online={online} session={session} restoreFocus={restoreFocus} onClose={() => setEditor(null)} onSaved={saved => {
      setItems(current => {
        if (!current) return [saved]
        if (current.some(item => item.id === saved.id)) return current.map(item => item.id === saved.id ? saved : item)
        return [...current, saved].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      })
      setNotice(`Saved “${saved.name}”.`)
    }} />}
    {deleting && <DeleteItem shopId={shopId} item={deleting} online={online} session={session} restoreFocus={restoreFocus} onClose={() => setDeleting(null)} onDeleted={() => {
      setItems(current => current?.filter(item => item.id !== deleting.id) ?? null)
      setNotice(`Deleted “${deleting.name}”.`)
      setDeleting(null)
    }} />}
  </section>
}
