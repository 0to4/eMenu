import { useMemo, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import { AlertCircle, Printer, QrCode } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { resolvePublicMenuUrl } from '@/lib/public-menu-url'

// Quiet zone: the QR standard asks for 4 empty modules on every side.
const QUIET_ZONE = 4

type Generated = { ok: true; size: number; path: string } | { ok: false }

/** Generated locally: the URL never leaves the browser. */
function generate(url: string): Generated {
  try {
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' })
    let path = ''
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) path += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`
      }
    }
    return { ok: true, size: modules.size + QUIET_ZONE * 2, path }
  } catch {
    return { ok: false }
  }
}

function QrImage({ code, url, className }: { code: { size: number; path: string }; url: string; className?: string }) {
  return <svg viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={`QR code for ${url}`} shapeRendering="crispEdges" className={className}>
    <rect width={code.size} height={code.size} fill="#ffffff" />
    <path d={code.path} fill="#000000" />
  </svg>
}

export function MenuQrDialog({ shopSlug, shopName, trigger }: {
  shopSlug: string
  shopName: string
  /** Custom opener, e.g. a sidebar item. Defaults to an outline button. */
  trigger?: ReactElement
}) {
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // The site address is checked once; the code then points at this shop's own menu, /s/<slug>.
  const target = useMemo(() => {
    const site = resolvePublicMenuUrl(import.meta.env.VITE_PUBLIC_MENU_URL, window.location.origin, import.meta.env.PROD)
    return site.ok ? { ...site, url: new URL(`s/${encodeURIComponent(shopSlug)}`, site.url).href } : site
  }, [shopSlug])
  // `attempt` is a dependency only so that "Try again" re-runs generation.
  const code = useMemo(() => (open && target.ok ? generate(target.url) : null), [open, target, attempt])
  const printable = target.ok && code?.ok ? { url: target.url, code } : null

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>
      {trigger ?? <Button variant="outline" size="lg"><QrCode data-icon="inline-start" />Show menu QR</Button>}
    </DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md motion-reduce:animate-none">
      <DialogHeader>
        <DialogTitle>Menu QR code</DialogTitle>
        <DialogDescription className="break-words">Customers scan this code to open the {shopName} menu. No sign-in needed.</DialogDescription>
      </DialogHeader>

      {!target.ok ? <Alert variant="destructive"><AlertCircle /><AlertTitle>Cannot make a QR code</AlertTitle><AlertDescription>{target.message}</AlertDescription></Alert>
        : code && !code.ok ? <div className="flex flex-col items-start gap-3">
          <Alert variant="destructive"><AlertCircle /><AlertTitle>Could not generate the QR code</AlertTitle><AlertDescription>No code is shown, so nothing wrong can be printed. Try again.</AlertDescription></Alert>
          <Button variant="outline" className="min-h-11" onClick={() => setAttempt(value => value + 1)}>Try again</Button>
        </div>
        : printable && <div className="flex flex-col items-center gap-4">
          {target.warning && <Alert className="w-full"><AlertCircle /><AlertTitle>Check the address before printing</AlertTitle><AlertDescription>{target.warning}</AlertDescription></Alert>}
          <QrImage code={printable.code} url={printable.url} className="aspect-square w-full max-w-64 rounded-md border" />
          <p className="w-full text-center text-sm break-all"><span className="sr-only">Menu address: </span>{printable.url}</p>
        </div>}

      <DialogFooter>
        <DialogClose asChild><Button variant="outline" className="min-h-11">Close</Button></DialogClose>
        {/* The browser does not tell the page whether printing happened, so no success message. */}
        <Button className="min-h-11" disabled={!printable} onClick={() => window.print()}><Printer data-icon="inline-start" />Print QR code</Button>
      </DialogFooter>
    </DialogContent>

    {/* Print-only handout. Rendered as a direct child of <body>; index.css hides every other body child when printing. */}
    {open && printable && createPortal(
      <div className="qr-print-sheet hidden flex-col items-center gap-[8mm] pt-[20mm] text-black print:flex">
        <h1 className="flex flex-col items-center text-center"><span className="text-[24pt] font-medium">{shopName}</span><span className="text-[32pt] font-semibold">Menu</span></h1>
        <QrImage code={printable.code} url={printable.url} className="size-[90mm]" />
        <p className="text-[14pt] break-all">{printable.url}</p>
      </div>,
      document.body,
    )}
  </Dialog>
}
