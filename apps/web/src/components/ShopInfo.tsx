import { useRef, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Lock, LoaderCircle } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { can, normalizePhone, shopPlace, type ManagedShop } from '@/lib/shops'

type FieldName = 'name' | 'phone' | 'addressLine' | 'township' | 'region'
const order: FieldName[] = ['name', 'phone', 'addressLine', 'township', 'region']
type Draft = Record<FieldName, string>

const toDraft = (shop: ManagedShop): Draft => ({
  name: shop.name, phone: shop.phone ?? '', addressLine: shop.addressLine ?? '', township: shop.township ?? '', region: shop.region ?? '',
})

function validate(field: FieldName, draft: Draft): string | undefined {
  const value = draft[field].trim()
  if (field === 'name') {
    if (!value) return 'Enter the shop name.'
    if (value.length > 120) return 'Use 120 characters or fewer.'
  }
  if (field === 'phone' && value) {
    const phone = normalizePhone(value)
    if (!phone || !/^\+[1-9][0-9]{6,14}$/.test(phone)) return 'Enter a phone number such as 09 123 456 789 or +959123456789.'
  }
  if (field === 'addressLine' && value.length > 300) return 'Use 300 characters or fewer.'
  if ((field === 'township' || field === 'region') && value.length > 80) return 'Use 80 characters or fewer.'
}

/**
 * Shop info. Only roles with `shop.edit` (OWNER) get the form; others see it read-only.
 * The API enforces the same rule (PATCH is 403 for a MANAGER).
 */
export function ShopInfo({ shop, onSaved }: { shop: ManagedShop; onSaved: (shop: ManagedShop) => void }) {
  if (!can(shop.role, 'shop.edit')) return <ShopInfoReadOnly shop={shop} />
  return <ShopInfoForm shop={shop} onSaved={onSaved} />
}

function ShopInfoReadOnly({ shop }: { shop: ManagedShop }) {
  const rows: [string, string | null][] = [
    ['Shop name', shop.name], ['Web address', `/s/${shop.slug}`], ['Phone', shop.phone],
    ['Address', shop.addressLine], ['Township, region', shopPlace(shop)],
  ]
  return <section className="flex min-w-0 flex-col gap-5" aria-labelledby="shop-info-heading">
    <h2 id="shop-info-heading" className="text-2xl font-semibold tracking-tight">Shop info</h2>
    <Alert><Lock /><AlertTitle>Only owners can change shop info</AlertTitle><AlertDescription>As a manager you can manage this shop’s menu. Ask an owner to update these details.</AlertDescription></Alert>
    <dl className="grid max-w-2xl gap-x-6 gap-y-3 rounded-2xl bg-card p-4 sm:grid-cols-[auto_1fr] sm:p-5">
      {rows.map(([label, value]) => <div key={label} className="contents">
        <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
        <dd className="break-words">{value || <span className="text-muted-foreground">Not set</span>}</dd>
      </div>)}
    </dl>
  </section>
}

function ShopInfoForm({ shop, onSaved }: { shop: ManagedShop; onSaved: (shop: ManagedShop) => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(shop))
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const initial = toDraft(shop)
  const changed = order.filter(field => draft[field].trim() !== initial[field].trim())

  function change(field: FieldName, value: string) {
    const next = { ...draft, [field]: value }
    setDraft(next)
    setSaved(false)
    if (errors[field]) setErrors(current => ({ ...current, [field]: validate(field, next) }))
  }
  function focusFirst(found: Partial<Record<FieldName, string>>) {
    const first = order.find(field => found[field])
    if (first) form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const found = Object.fromEntries(order.map(field => [field, validate(field, draft)])) as Partial<Record<FieldName, string>>
    setErrors(found)
    if (order.some(field => found[field])) { setError('Check the highlighted fields.'); focusFirst(found); return }
    if (changed.length === 0) { setError(null); setSaved(true); return }
    // Send only what changed; blank optional fields clear the stored value.
    const body = Object.fromEntries(changed.map(field => [field,
      field === 'phone' ? normalizePhone(draft.phone) : field === 'name' ? draft.name.trim() : draft[field].trim() || null]))
    busy.current = true; setPending(true); setError(null); setSaved(false)
    try {
      const response = await fetch(`/api/manager/shops/${encodeURIComponent(shop.id)}`, {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        const fields: Partial<Record<FieldName, string>> = {}
        for (const field of order) if (typeof data?.error?.fields?.[field] === 'string') fields[field] = data.error.fields[field]
        setErrors(fields)
        setError(response.status === 403 ? 'Your role in this shop no longer allows editing shop info.'
          : response.status === 401 ? 'Your session expired. Sign in again, then save.'
          : data?.error?.message ?? 'Could not save. Please try again.')
        focusFirst(fields)
        return
      }
      // Show what was stored (e.g. 09… becomes +959…), so nothing looks unsaved.
      setDraft(toDraft(data.shop as ManagedShop))
      setSaved(true)
      onSaved(data.shop as ManagedShop)
    } catch {
      setError('Could not reach the server. Your changes are kept; try again.')
    } finally { busy.current = false; setPending(false) }
  }

  const input = (field: FieldName, label: string, hint: string, extra: React.ComponentProps<typeof Input> = {}) => <Field data-invalid={!!errors[field]}>
    <FieldLabel htmlFor={`info-${field}`}>{label}</FieldLabel>
    <Input id={`info-${field}`} name={field} value={draft[field]} readOnly={pending} className="min-h-11"
      aria-invalid={!!errors[field]} aria-describedby={`info-${field}-hint${errors[field] ? ` info-${field}-error` : ''}`}
      onChange={event => change(field, event.target.value)}
      onBlur={() => setErrors(current => ({ ...current, [field]: validate(field, draft) }))} {...extra} />
    <FieldDescription id={`info-${field}-hint`}>{hint}</FieldDescription>
    {errors[field] && <FieldError id={`info-${field}-error`}>{errors[field]}</FieldError>}
  </Field>

  return <section className="flex min-w-0 flex-col gap-5" aria-labelledby="shop-info-heading">
    <div className="flex flex-col gap-1">
      <h2 id="shop-info-heading" className="text-2xl font-semibold tracking-tight">Shop info</h2>
      <p className="text-sm text-muted-foreground">Shown on the public menu page. Only owners can change it.</p>
    </div>
    <form ref={form} onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-5" aria-busy={pending}>
      <FieldGroup>
        {input('name', 'Shop name', '1–120 characters.', { autoComplete: 'organization', required: true })}
        <Field>
          <FieldLabel htmlFor="info-slug">Web address</FieldLabel>
          <Input id="info-slug" value={`/s/${shop.slug}`} readOnly disabled className="min-h-11" aria-describedby="info-slug-hint" />
          <FieldDescription id="info-slug-hint">Fixed, because it is printed in QR codes.</FieldDescription>
        </Field>
        {input('phone', 'Phone (optional)', 'For example 09 123 456 789. Leave blank to remove.', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
        {input('addressLine', 'Address (optional)', 'Street, building, ward. Leave blank to remove.', { autoComplete: 'street-address' })}
        <div className="grid gap-5 sm:grid-cols-2">
          {input('township', 'Township (optional)', 'e.g. Sanchaung')}
          {input('region', 'Region or state (optional)', 'e.g. Yangon')}
        </div>
      </FieldGroup>
      {error && <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not save shop info</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {saved && !error && <Alert role="status"><CheckCircle2 /><AlertTitle>Shop info saved.</AlertTitle></Alert>}
      <span role="status" className="sr-only">{pending ? 'Saving shop info…' : ''}</span>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="min-h-11" aria-disabled={pending}>{pending && <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />}{pending ? 'Saving…' : 'Save changes'}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={pending || changed.length === 0}
          onClick={() => { setDraft(initial); setErrors({}); setError(null); setSaved(false) }}>Undo changes</Button>
      </div>
    </form>
  </section>
}
