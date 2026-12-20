// Vercel Function entry: every /api/* request is rewritten here (see vercel.json) and handed to
// the same Hono app the local Node server runs. The original URL is kept, so routing is unchanged.
import { app } from '../apps/api/src/app.js'

const handler = (request: Request) => app.fetch(request)
export const GET = handler
export const HEAD = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const OPTIONS = handler
