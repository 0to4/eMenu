import { randomUUID } from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { requireManager, requireShopPermission, requireUuidParam, type ShopEnv } from './middleware.js'

/**
 * Menu photos in Neon Object Storage, bucket `menu` (declared in neon.ts, access public_read).
 * The S3 client reads AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3 and AWS_REGION
 * from the environment. Those are S3-standard variable names; the endpoint is the Neon branch's
 * storage host, not Amazon. Neon requires path-style addressing.
 * Writes need the branch credential (only this API has it); reads are anonymous, so the public
 * menu loads each photo straight from Neon at <endpoint>/menu/<key>. The database stores that URL.
 */
export const BUCKET = 'menu'
const s3 = new S3Client({ forcePathStyle: true })

function publicUrl(key: string): string {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3
  if (!endpoint) throw new Error('Set AWS_ENDPOINT_URL_S3 (run `neon env pull`).')
  return `${endpoint.replace(/\/+$/, '')}/${BUCKET}/${key}`
}

// Vercel Functions reject request bodies over 4.5 MB, so photos are capped at 4 MB.
const MAX_BYTES = 4 * 1024 * 1024
const types = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
} as const
type ImageType = keyof typeof types

/** Check the file's first bytes, so a renamed non-image cannot be stored as one. */
function matchesType(bytes: Uint8Array, type: ImageType): boolean {
  const at = (offset: number, ...values: number[]) => values.every((v, i) => bytes[offset + i] === v)
  const ascii = (offset: number, text: string) => [...text].every((ch, i) => bytes[offset + i] === ch.charCodeAt(0))
  switch (type) {
    case 'image/jpeg': return at(0, 0xff, 0xd8, 0xff)
    case 'image/png': return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    case 'image/gif': return ascii(0, 'GIF87a') || ascii(0, 'GIF89a')
    case 'image/webp': return ascii(0, 'RIFF') && ascii(8, 'WEBP')
    case 'image/avif': return ascii(4, 'ftyp') && (ascii(8, 'avif') || ascii(8, 'avis'))
  }
}

export const mediaRoutes = new Hono<ShopEnv>()

mediaRoutes.onError((error, c) => {
  // Log the real cause server-side; the client only sees a generic message.
  console.error(`[api] ${c.req.method} ${c.req.path} failed:`, error)
  return c.json({
  error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
}, 500)
})

// Upload one photo for a shop's menu. Body: the raw image bytes; Content-Type: its image type.
mediaRoutes.post('/manager/shops/:shopId/images',
  requireManager, requireUuidParam('shopId', 'shop'), requireShopPermission('menu.write'),
  bodyLimit({ maxSize: MAX_BYTES, onError: (c) => c.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Photos can be at most 4 MB.' } }, 413) }),
  async (c) => {
    const type = (c.req.header('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
    if (!(type in types)) {
      return c.json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Upload a JPEG, PNG, WebP, GIF, or AVIF image.' } }, 415)
    }
    const bytes = new Uint8Array(await c.req.arrayBuffer())
    if (bytes.length === 0) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'The file is empty.' } }, 400)
    if (!matchesType(bytes, type as ImageType)) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: 'The file is not a valid image of that type.' } }, 400)
    }
    const shopId = c.get('membership').shopId
    // A new key per upload: never overwrite, so cached copies stay correct (Neon's guidance).
    const key = `shops/${shopId}/${randomUUID()}.${types[type as ImageType]}`
    await s3.send(new PutObjectCommand({
      Bucket: BUCKET, Key: key, Body: bytes, ContentType: type,
      CacheControl: 'public, max-age=31536000, immutable',
    }))
    return c.json({ url: publicUrl(key), contentType: type, size: bytes.length }, 201)
  })
