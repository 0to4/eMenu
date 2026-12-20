import { MapPin, Phone } from 'lucide-react'
import { CallButton, DirectionsButton, ShareButton } from '@/components/ShopActions'
import { shopPlace, type PublicShop } from '@/lib/shops'

/** Top of a shop's public menu: name, where it is, how to reach it, and quick actions. */
export function ShopHeaderCard({ shop, shareUrl }: { shop: PublicShop; shareUrl: string }) {
  const place = shopPlace(shop)
  return <section aria-labelledby="shop-name" className="flex flex-col gap-4 rounded-2xl bg-card p-4 sm:p-6">
    <div className="flex min-w-0 flex-col gap-1.5">
      <h1 id="shop-name" className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">{shop.name}</h1>
      {(shop.addressLine || place) && <p className="flex items-start gap-1.5 break-words text-muted-foreground">
        <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{[shop.addressLine, place].filter(Boolean).join(', ')}</span>
      </p>}
      {shop.phone && <p className="flex items-center gap-1.5 text-muted-foreground">
        <Phone className="size-4 shrink-0" aria-hidden="true" /><span>{shop.phone}</span>
      </p>}
    </div>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2 sm:flex sm:flex-wrap">
      <CallButton shop={shop} />
      <DirectionsButton shop={shop} />
      <ShareButton title={`${shop.name} menu`} url={shareUrl} />
    </div>
    <p className="text-sm text-muted-foreground">Food and drinks. All prices in Myanmar kyat (MMK).</p>
  </section>
}
