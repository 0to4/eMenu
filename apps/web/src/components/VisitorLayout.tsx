import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Visitor pages, mobile first: a slim sticky top bar (back link or brand, a title that
 * truncates, optional actions on the right) above a single content column.
 */
export function VisitorLayout({ title, back, actions, children, width = 'wide' }: {
  /** Shown in the top bar. Pages still render their own <h1> in the content. */
  title?: string
  back?: { to: string; label: string }
  actions?: ReactNode
  children: ReactNode
  width?: 'wide' | 'narrow'
}) {
  return <div className="min-h-svh bg-background text-foreground">
    <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3 sm:px-6">
        {back
          ? <Link to={back.to} className="-ml-1 flex min-h-11 min-w-0 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-medium text-primary hover:bg-card focus-visible:outline-2 focus-visible:outline-ring">
            <ChevronLeft className="size-5" aria-hidden="true" /><span className="max-w-[9rem] truncate">{back.label}</span>
          </Link>
          : <Link to="/" className="flex min-h-11 items-center rounded-lg px-2 text-lg font-semibold tracking-tight text-primary focus-visible:outline-2 focus-visible:outline-ring">eMenu</Link>}
        {title && <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold sm:text-base" aria-hidden="true">{title}</p>}
        {!title && <span className="flex-1" />}
        <div className="flex shrink-0 items-center gap-1">{actions}</div>
      </div>
    </header>
    <main className={cn('mx-auto flex flex-col gap-6 px-4 pt-5 pb-12 sm:px-6 sm:pt-8', width === 'wide' ? 'max-w-5xl' : 'max-w-md')}>
      {children}
    </main>
  </div>
}
