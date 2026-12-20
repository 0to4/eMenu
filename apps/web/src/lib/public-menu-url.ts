export type PublicMenuUrl =
  | { ok: true; url: string; warning?: string }
  | { ok: false; message: string }

function isLoopback(hostname: string) {
  return hostname === 'localhost' || hostname.endsWith('.localhost')
    || /^127\./.test(hostname) || hostname === '[::1]' || hostname === '0.0.0.0'
}

/**
 * The address printed in the QR code. It is the public menu (`/`) on the configured
 * public origin, never the panel, login route, or API.
 * Production builds require VITE_PUBLIC_MENU_URL and refuse loopback addresses, so a
 * localhost URL cannot end up on a printed code. Development falls back to the current
 * origin with a warning.
 */
export function resolvePublicMenuUrl(configured: string | undefined, currentOrigin: string, production: boolean): PublicMenuUrl {
  const raw = configured?.trim()
  if (!raw) {
    if (production) return { ok: false, message: 'The public menu address is not configured. Set VITE_PUBLIC_MENU_URL and rebuild the app.' }
    const url = new URL('/', currentOrigin)
    return {
      ok: true, url: url.href,
      warning: isLoopback(url.hostname)
        ? 'This is a local development address. Phones cannot open it, so do not print this code.'
        : 'VITE_PUBLIC_MENU_URL is not set; using this page’s address.',
    }
  }
  let url: URL
  try { url = new URL(raw) } catch {
    return { ok: false, message: 'VITE_PUBLIC_MENU_URL is not a valid absolute URL.' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, message: 'VITE_PUBLIC_MENU_URL must start with https://.' }
  if (url.username || url.password) return { ok: false, message: 'VITE_PUBLIC_MENU_URL must not contain credentials.' }
  if (production && url.protocol !== 'https:') return { ok: false, message: 'VITE_PUBLIC_MENU_URL must use https:// in production.' }
  if (production && isLoopback(url.hostname)) return { ok: false, message: 'VITE_PUBLIC_MENU_URL points to this computer (localhost). Use the public address.' }
  // The public menu lives at "/", so only a bare site address is accepted.
  if (url.pathname !== '/' || url.search || url.hash) {
    return { ok: false, message: 'VITE_PUBLIC_MENU_URL must be the site address only, for example https://menu.example.com.' }
  }
  return {
    ok: true, url: url.href,
    warning: isLoopback(url.hostname) ? 'This is a local development address. Phones cannot open it, so do not print this code.' : undefined,
  }
}
