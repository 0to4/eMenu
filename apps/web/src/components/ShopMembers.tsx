import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Crown, LoaderCircle, UserMinus, UserPlus, UserRound } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Skeleton } from '@/components/ui/skeleton'
import { can, roleLabels, type ManagedShop, type ShopRole } from '@/lib/shops'

type Member = { userId: string; username: string; name: string; role: ShopRole; createdAt: string }
type Pending = { kind: 'remove' | 'leave'; member: Member } | null

async function readError(response: Response): Promise<{ message: string; field?: string }> {
  const body = await response.json().catch(() => null)
  return { message: body?.error?.message ?? 'The request could not be completed. Please try again.', field: body?.error?.fields?.username }
}

export function RoleBadge({ role }: { role: ShopRole }) {
  return <span className={role === 'OWNER'
    ? 'inline-flex items-center gap-1 rounded-full border border-secondary-foreground/30 bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground'
    : 'inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-xs font-medium text-foreground'}>
    {role === 'OWNER' ? <Crown className="size-3.5" aria-hidden="true" /> : <UserRound className="size-3.5" aria-hidden="true" />}
    {roleLabels[role]}
  </span>
}

/**
 * Members of one shop. Everyone in the shop can see the list and leave; only roles with
 * `members.manage` (OWNER) see the add form, role changes and Remove. The API enforces the same.
 */
export function ShopMembers({ shop, currentUserId, onLeft, onOwnRoleChanged }: {
  shop: ManagedShop
  currentUserId: string
  onLeft: () => void
  /** The signed-in user's own role changed; the panel refetches their shops so `shop.role` updates. */
  onOwnRoleChanged: () => void
}) {
  const manage = can(shop.role, 'members.manage')
  const url = `/api/manager/shops/${encodeURIComponent(shop.id)}/members`
  const [members, setMembers] = useState<Member[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyUser, setBusyUser] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoadError(false)
    void fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Members request failed')
        const data: { members: Member[] } = await response.json()
        if (!controller.signal.aborted) setMembers(data.members)
      }).catch(() => { if (!controller.signal.aborted) setLoadError(true) })
    return () => controller.abort()
  }, [url, attempt])

  const ownerCount = members?.filter(member => member.role === 'OWNER').length ?? 0

  async function changeRole(member: Member, role: ShopRole) {
    setBusyUser(member.userId); setActionError(null); setNotice(null)
    try {
      const response = await fetch(`${url}/${encodeURIComponent(member.userId)}`, {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }),
      })
      if (!response.ok) { setActionError((await readError(response)).message); return }
      const data: { member: Member } = await response.json()
      setMembers(current => current?.map(m => m.userId === member.userId ? data.member : m) ?? null)
      setNotice(`${data.member.name} is now ${roleLabels[role].toLowerCase()}.`)
      // Stepping down from OWNER removes this user's own right to manage members.
      if (member.userId === currentUserId) onOwnRoleChanged()
    } catch { setActionError('Could not reach the server. Nothing was changed; try again.') }
    finally { setBusyUser(null) }
  }

  async function remove(member: Member, leaving: boolean) {
    setBusyUser(member.userId); setActionError(null); setNotice(null)
    try {
      const response = await fetch(`${url}/${encodeURIComponent(member.userId)}`, { method: 'DELETE', credentials: 'same-origin' })
      if (!response.ok) { setActionError((await readError(response)).message); return }
      if (leaving) { onLeft(); return }
      setMembers(current => current?.filter(m => m.userId !== member.userId) ?? null)
      setNotice(`Removed ${member.name} from ${shop.name}.`)
    } catch { setActionError('Could not reach the server. Nothing was changed; try again.') }
    finally { setBusyUser(null); setPending(null) }
  }

  return <section className="flex min-w-0 flex-col gap-5" aria-labelledby="members-heading">
    <div className="flex flex-col gap-1">
      <h2 id="members-heading" className="text-2xl font-semibold tracking-tight">Members{members ? ` (${members.length})` : ''}</h2>
      <p className="text-sm text-muted-foreground">
        Owners manage the menu and the people in this shop. Managers manage the menu only. Your role: <RoleBadge role={shop.role} />
      </p>
    </div>
    {manage && <AddMember url={url} onAdded={member => { setMembers(current => [...(current ?? []), member]); setNotice(`Added ${member.name} as ${roleLabels[member.role].toLowerCase()}.`) }} />}
    {notice && <Alert role="status"><CheckCircle2 /><AlertTitle className="break-words">{notice}</AlertTitle></Alert>}
    {actionError && <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not update members</AlertTitle><AlertDescription>{actionError}</AlertDescription></Alert>}
    {loadError ? <div className="flex flex-col items-start gap-3">
      <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not load members</AlertTitle><AlertDescription>Check your connection, then try again.</AlertDescription></Alert>
      <Button variant="outline" className="min-h-11" onClick={() => setAttempt(value => value + 1)}>Try again</Button>
    </div>
      : members === null ? <div aria-busy="true" aria-label="Loading members"><p className="sr-only" role="status">Loading members…</p>
        <div className="flex flex-col gap-3" aria-hidden="true">{[0, 1].map(key => <Skeleton key={key} className="h-20 motion-reduce:animate-none" />)}</div></div>
      : <ul className="flex flex-col gap-2">{members.map(member => {
        const isSelf = member.userId === currentUserId
        const lastOwner = member.role === 'OWNER' && ownerCount === 1
        const busy = busyUser === member.userId
        return <li key={member.userId} className="flex min-w-0 flex-col gap-3 rounded-2xl bg-card p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="flex flex-wrap items-center gap-2 font-semibold"><span className="break-words">{member.name}</span>{isSelf && <span className="text-sm font-normal text-muted-foreground">(you)</span>}<RoleBadge role={member.role} /></p>
            <p className="break-all text-sm text-muted-foreground">@{member.username}</p>
            {lastOwner && manage && <p className="text-xs text-muted-foreground">Only owner. Make someone else an owner before changing this.</p>}
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {manage && !lastOwner && <Button variant="outline" className="min-h-11" disabled={busy}
              aria-label={member.role === 'OWNER' ? `Make ${member.name} a manager` : `Make ${member.name} an owner`}
              onClick={() => changeRole(member, member.role === 'OWNER' ? 'MANAGER' : 'OWNER')}>
              {busy && <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />}
              {member.role === 'OWNER' ? 'Make manager' : 'Make owner'}
            </Button>}
            {isSelf ? !lastOwner && <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => setPending({ kind: 'leave', member })}>
              <UserMinus data-icon="inline-start" />Leave shop
            </Button>
              : manage && !lastOwner && <Button variant="outline" className="min-h-11" disabled={busy} aria-label={`Remove ${member.name}`} onClick={() => setPending({ kind: 'remove', member })}>
                <UserMinus data-icon="inline-start" />Remove
              </Button>}
          </div>
        </li>
      })}</ul>}
    <AlertDialog open={pending !== null} onOpenChange={open => { if (!open && !busyUser) setPending(null) }}>
      <AlertDialogContent className="motion-reduce:animate-none">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{pending?.kind === 'leave' ? `Leave ${shop.name}?` : `Remove ${pending?.member.name} from ${shop.name}?`}</AlertDialogTitle>
          <AlertDialogDescription>{pending?.kind === 'leave'
            ? 'You will lose access to this shop’s menu. An owner can add you again.'
            : 'They will lose access to this shop’s menu. You can add them again later.'}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:justify-between">
          <AlertDialogAction variant="destructive" className="min-h-11" aria-disabled={!!busyUser}
            onClick={event => { event.preventDefault(); if (pending && !busyUser) void remove(pending.member, pending.kind === 'leave') }}>
            {busyUser ? 'Working…' : pending?.kind === 'leave' ? 'Leave shop' : 'Remove'}
          </AlertDialogAction>
          <AlertDialogCancel className="min-h-11" disabled={!!busyUser}>Cancel</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
}

function AddMember({ url, onAdded }: { url: string; onAdded: (member: Member) => void }) {
  const [username, setUsername] = useState('')
  const [role, setRole] = useState<ShopRole>('MANAGER')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!username.trim()) { setFieldError('Enter the username of the person to add.'); input.current?.focus(); return }
    setPending(true); setError(null); setFieldError(null)
    try {
      const response = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: username.trim(), role }) })
      if (!response.ok) {
        const { message, field } = await readError(response)
        if (field) { setFieldError(field); input.current?.focus() } else setError(message)
        return
      }
      const data: { member: Member } = await response.json()
      setUsername(''); setRole('MANAGER')
      onAdded(data.member)
      input.current?.focus()
    } catch { setError('Could not reach the server. Nothing was added; try again.') }
    finally { setPending(false) }
  }

  return <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-2xl bg-card p-4 sm:p-5" aria-busy={pending} aria-labelledby="add-member-heading">
    <h3 id="add-member-heading" className="flex items-center gap-2 font-semibold"><UserPlus className="size-4" aria-hidden="true" />Add a member</h3>
    <Field data-invalid={!!fieldError}>
      <FieldLabel htmlFor="member-username">Username</FieldLabel>
      <Input ref={input} id="member-username" value={username} readOnly={pending} className="min-h-11" autoComplete="off" autoCapitalize="none" spellCheck={false}
        aria-invalid={!!fieldError} aria-describedby={`member-username-hint${fieldError ? ' member-username-error' : ''}`}
        onChange={event => { setUsername(event.target.value); if (fieldError) setFieldError(null) }} />
      <FieldDescription id="member-username-hint">They need an eMenu account first (sign up at /panel/signup).</FieldDescription>
      {fieldError && <FieldError id="member-username-error">{fieldError}</FieldError>}
    </Field>
    <FieldSet>
      <FieldLegend variant="label">Role</FieldLegend>
      <RadioGroup value={role} onValueChange={value => setRole(value as ShopRole)} disabled={pending} className="gap-3">
        {(['MANAGER', 'OWNER'] as const).map(value => <Field key={value} orientation="horizontal">
          <RadioGroupItem id={`member-role-${value}`} value={value} aria-describedby={`member-role-${value}-hint`} />
          <div className="flex flex-col gap-1">
            <FieldLabel htmlFor={`member-role-${value}`}>{roleLabels[value]}</FieldLabel>
            <FieldDescription id={`member-role-${value}-hint`}>{value === 'OWNER' ? 'Manages the menu and the people in this shop.' : 'Manages the menu only.'}</FieldDescription>
          </div>
        </Field>)}
      </RadioGroup>
    </FieldSet>
    {error && <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not add member</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
    <span role="status" className="sr-only">{pending ? 'Adding member…' : ''}</span>
    <Button type="submit" className="min-h-11 w-fit" aria-disabled={pending}>{pending && <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />}{pending ? 'Adding…' : 'Add member'}</Button>
  </form>
}
