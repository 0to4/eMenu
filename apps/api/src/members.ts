import { Hono, type Context } from 'hono'
import { database } from './database.js'
import { limitWriteBody, requireJson, requireManager, requireShopPermission, requireUuidParam, type ShopEnv } from './middleware.js'
import { can, isShopRole } from './permissions.js'

/** /api/manager/shops/:shopId/members — who is in a shop and with which role. */
export const memberRoutes = new Hono<ShopEnv>()
memberRoutes.use('*', requireManager, requireUuidParam('shopId', 'shop'))

const memberSelect = `SELECT user.id AS userId, user.username, user.name, shop_member.role, shop_member.created_at AS createdAt
  FROM shop_member JOIN user ON user.id = shop_member.user_id`
const order = `ORDER BY CASE shop_member.role WHEN 'OWNER' THEN 0 ELSE 1 END, user.username`

const lastOwner = (c: Context) => c.json({
  error: { code: 'LAST_OWNER', message: 'A shop must keep at least one owner. Make someone else an owner first.' },
}, 409)
const memberNotFound = (c: Context) => c.json({ error: { code: 'NOT_FOUND', message: 'This person is not a member of the shop.' } }, 404)
const isLastOwnerError = (error: unknown) => error instanceof Error && /at least one OWNER/.test(error.message)
// Better Auth user IDs are random URL-safe strings, not UUIDs.
const validUserId = (value: string | undefined) => /^[A-Za-z0-9_-]{1,64}$/.test(value ?? '')

memberRoutes.get('/', requireShopPermission('shop.view'), (c) => {
  const members = database.prepare(`${memberSelect} WHERE shop_member.shop_id = ? ${order}`).all(c.get('membership').shopId)
  return c.json({ members })
})

memberRoutes.post('/', requireShopPermission('members.manage'), requireJson, limitWriteBody, async (c) => {
  let input: unknown
  try { input = await c.req.json() } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400)
  }
  const source = (input && typeof input === 'object' && !Array.isArray(input) ? input : {}) as Record<string, unknown>
  const fields: Record<string, string> = Object.create(null)
  for (const key of Object.keys(source)) if (key !== 'username' && key !== 'role') fields[key] = 'This property is not supported.'
  const username = typeof source.username === 'string' ? source.username.trim().toLowerCase() : ''
  if (!username) fields.username = 'Enter the username of the person to add.'
  if (!isShopRole(source.role)) fields.role = 'Choose OWNER or MANAGER.'
  if (Object.keys(fields).length > 0) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields } }, 400)
  }
  const user = database.prepare('SELECT id FROM user WHERE username = ?').get(username) as { id: string } | undefined
  if (!user) {
    return c.json({ error: { code: 'USER_NOT_FOUND', message: 'No account has that username.', fields: { username: 'No account has that username. They need to sign up first.' } } }, 404)
  }
  const { shopId } = c.get('membership')
  try {
    database.prepare('INSERT INTO shop_member (shop_id, user_id, role, created_at) VALUES (?, ?, ?, ?)')
      .run(shopId, user.id, source.role as string, new Date().toISOString())
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: shop_member/.test(error.message)) {
      return c.json({ error: { code: 'ALREADY_MEMBER', message: 'This person is already a member.', fields: { username: 'Already a member of this shop.' } } }, 409)
    }
    throw error
  }
  const member = database.prepare(`${memberSelect} WHERE shop_member.shop_id = ? AND shop_member.user_id = ?`).get(shopId, user.id)
  return c.json({ member }, 201)
})

memberRoutes.patch('/:userId', requireShopPermission('members.manage'), requireJson, limitWriteBody, async (c) => {
  const userId = c.req.param('userId')
  if (!validUserId(userId)) return memberNotFound(c)
  let input: unknown
  try { input = await c.req.json() } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } }, 400)
  }
  const source = (input && typeof input === 'object' && !Array.isArray(input) ? input : {}) as Record<string, unknown>
  const extra = Object.keys(source).filter(key => key !== 'role')
  if (!isShopRole(source.role) || extra.length > 0) {
    const fields: Record<string, string> = Object.fromEntries(extra.map(key => [key, 'This property is not supported.']))
    if (!isShopRole(source.role)) fields.role = 'Choose OWNER or MANAGER.'
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Check the supplied fields.', fields } }, 400)
  }
  const { shopId } = c.get('membership')
  try {
    const changed = database.prepare('UPDATE shop_member SET role = ? WHERE shop_id = ? AND user_id = ?').run(source.role as string, shopId, userId)
    if (Number(changed.changes) === 0) return memberNotFound(c)
  } catch (error) {
    if (isLastOwnerError(error)) return lastOwner(c)
    throw error
  }
  const member = database.prepare(`${memberSelect} WHERE shop_member.shop_id = ? AND shop_member.user_id = ?`).get(shopId, userId)
  return c.json({ member })
})

// OWNERs may remove anyone; any member may remove themselves (leave). The last OWNER can do neither.
memberRoutes.delete('/:userId', requireShopPermission('shop.view'), (c) => {
  const userId = c.req.param('userId')
  if (!validUserId(userId)) return memberNotFound(c)
  const membership = c.get('membership')
  const leaving = userId === c.get('userId')
  if (!leaving && !can(membership.role, 'members.manage')) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Your role in this shop does not allow this.' } }, 403)
  }
  try {
    const removed = database.prepare('DELETE FROM shop_member WHERE shop_id = ? AND user_id = ?').run(membership.shopId, userId)
    if (Number(removed.changes) === 0) return memberNotFound(c)
  } catch (error) {
    if (isLastOwnerError(error)) return lastOwner(c)
    throw error
  }
  return c.body(null, 204)
})
