import { useEffect, useRef, useState } from 'react'
import { Check, Navigation, Phone, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { directionsUrl } from '@/lib/maps'
import type { PublicShop } from '@/lib/shops'

type Size = 'default' | 'lg' | 'icon-lg'

export function CallButton({ shop, size = 'lg', variant = 'default' }: { shop: PublicShop; size?: Size; variant?: 'default' | 'outline' }) {
  if (!shop.phone) return null
  return <Button asChild size={size === 'icon-lg' ? 'icon-lg' : size} variant={variant} className="relative z-10 min-h-11">
    <a href={`tel:${shop.phone}`} aria-label={`Call ${shop.name}, ${shop.phone}`}>
      <Phone data-icon={size === 'icon-lg' ? undefined : 'inline-start'} aria-hidden="true" />{size !== 'icon-lg' && 'Call'}
    </a>
  </Button>
}

export function DirectionsButton({ shop, size = 'lg' }: { shop: PublicShop; size?: Size }) {
  const href = directionsUrl(shop)
  if (!href) return null
  return <Button asChild size={size === 'icon-lg' ? 'icon-lg' : size} variant="outline" className="relative z-10 min-h-11">
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${shop.name} (opens Google Maps)`}>
      <Navigation data-icon={size === 'icon-lg' ? undefined : 'inline-start'} aria-hidden="true" />{size !== 'icon-lg' && 'Directions'}
    </a>
  </Button>
}

/**
 * The phone's share sheet when available (Web Share API), otherwise copy the link.
 * Cancelling the share sheet is not an error.
 */
export function ShareButton({ title, url, size = 'lg' }: { title: string; url: string; size?: Size }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function share() {
    setFailed(false)
    if (navigator.share) {
      try { await navigator.share({ title, url }) } catch { /* cancelled */ }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2500)
    } catch { setFailed(true) }
  }

  const icon = copied ? <Check aria-hidden="true" data-icon={size === 'icon-lg' ? undefined : 'inline-start'} /> : <Share2 aria-hidden="true" data-icon={size === 'icon-lg' ? undefined : 'inline-start'} />
  return <>
    <Button type="button" size={size === 'icon-lg' ? 'icon-lg' : size} variant={size === 'icon-lg' ? 'ghost' : 'outline'} className="relative z-10 min-h-11 min-w-11"
      aria-label={size === 'icon-lg' ? `Share ${title}` : undefined} onClick={share}>
      {icon}{size !== 'icon-lg' && (copied ? 'Link copied' : 'Share')}
    </Button>
    <span role="status" className="sr-only">{copied ? 'Link copied to clipboard.' : failed ? `Could not copy. The link is ${url}` : ''}</span>
  </>
}
