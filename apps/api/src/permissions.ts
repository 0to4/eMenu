/**
 * Role-based access control for shops. The single source of truth for who may do what;
 * routes ask `can(role, permission)` and never compare role names themselves.
 * Mirrored for display only in apps/web/src/lib/shops.ts — the API is what enforces it.
 */
export const shopRoles = ['OWNER', 'MANAGER'] as const
export type ShopRole = typeof shopRoles[number]

export const permissions = {
  /** See the shop in the panel, its items and its members. */
  'shop.view': ['OWNER', 'MANAGER'],
  /** Edit the shop's own info: name, phone, address, township, region. */
  'shop.edit': ['OWNER'],
  /** Create, edit and delete menu items. */
  'menu.write': ['OWNER', 'MANAGER'],
  /** Add members, change roles, remove other members. */
  'members.manage': ['OWNER'],
} as const satisfies Record<string, readonly ShopRole[]>

export type Permission = keyof typeof permissions

export function can(role: ShopRole, permission: Permission): boolean {
  return (permissions[permission] as readonly ShopRole[]).includes(role)
}

export const isShopRole = (value: unknown): value is ShopRole => shopRoles.includes(value as ShopRole)
