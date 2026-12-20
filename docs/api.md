# API contract

## General
Application endpoints use JSON under `/api`. Better Auth owns `/api/auth/*`; use its React client and documented username plugin rather than inventing login endpoints.

The app is multi-shop: every menu item belongs to exactly one shop, and users join shops through **memberships** with a role, `OWNER` or `MANAGER` (role-based access control). Every shop keeps at least one `OWNER`. Public reads address a shop by its **slug**; manager routes address it by its **ID** and check the caller's role in that shop.

Public shop representation (no ID, no owner):

```json
{
  "slug": "golden-bowl",
  "name": "Golden Bowl",
  "phone": "+959123456789",
  "addressLine": "No. 12, Bogyoke Road",
  "township": "Sanchaung",
  "region": "Yangon"
}
```

Manager shop representation adds `id`, the caller's `role` in that shop (`"OWNER"` or `"MANAGER"`), `itemCount`, `createdAt`, and `updatedAt`.

Member representation:

```json
{ "userId": "aB3dE…", "username": "staff1", "name": "Ma Hla", "role": "MANAGER", "createdAt": "2026-12-20T09:00:00.000Z" }
```

Item representation (same for public and manager reads):

```json
{
  "id": "8b027d58-9287-4de1-a770-d6aec067631f",
  "name": "Vegetable bowl",
  "description": "Seasonal vegetables and rice",
  "priceMinor": 1200,
  "imageUrl": "/api/images/images.jpeg",
  "isHalal": false,
  "isVegetarian": true,
  "isVegan": false,
  "spiceLevel": 1,
  "createdAt": "2026-12-13T10:00:00.000Z",
  "updatedAt": "2026-12-13T10:00:00.000Z"
}
```

`priceMinor` is an integer whole-kyat amount for this app: `1200` displays as MMK 1,200, not MMK 12. `isHalal`, `isVegetarian`, and `isVegan` are JSON booleans; `false` means "not marked", not "confirmed not". `spiceLevel` is 0 (not spicy), 1 (mild), 2 (medium), or 3 (hot). A vegan item is always vegetarian. `phone` is E.164. Nullable fields are returned as `null`. Timestamps use UTC ISO 8601 strings.

## Endpoints
Implemented: public shop and item reads by slug, manager shop list/create, role-checked item CRUD and member management per shop, manager session endpoint, Better Auth endpoints, and public local-image reads. Shop info is edited with PATCH (OWNER only); there is no shop delete endpoint.

`GET /api/manager` requires a live Better Auth session and returns 200 `{ "user": { "id": "...", "username": "...", "name": "..." } }`; anonymous, revoked, and expired sessions return 401. Responses are not cached.

Authentication uses `POST /api/auth/sign-in/username`, `GET /api/auth/get-session`, and `POST /api/auth/sign-out` via the Better Auth client. Better Auth's own signup (`/api/auth/sign-up/email`) is disabled in the HTTP server configuration; managers register only through `POST /api/signup` below. Auth POST requests with an untrusted Origin are rejected. Username validation permits `@`, letters, digits, underscores, dots, and hyphens; Better Auth normalizes usernames to lowercase.

Local images: `GET` and `HEAD /api/images/:filename` serve raster images from `apps/api/images`. Example: `/api/images/images.jpeg`; filenames with spaces must be URL-encoded, e.g. `/api/images/images%20(1).jpeg`. JPEG, PNG, WebP, GIF, and AVIF extensions are supported. Missing files and unsafe filenames return 404; there is no directory listing or upload endpoint. The same paths work through the Vite `/api` proxy and are stored on seeded menu items.

| Method | Path | Access | Success |
| --- | --- | --- | --- |
| POST | `/api/signup` | Public, same-origin, rate-limited | 201 `{ "user": { "id", "username", "name" } }` plus a session cookie |
| GET | `/api/shops` | Public | 200 `{ "shops": [public shop + `itemCount`, ...] }`, by name |
| GET | `/api/shops/:slug` | Public | 200 `{ "shop": public shop }` |
| GET | `/api/shops/:slug/menu-items` | Public | 200 `{ "items": [...] }` |
| GET | `/api/shops/:slug/menu-items/:id` | Public | 200 `{ "item": ... }` |
| GET | `/api/manager/shops` | Manager session | 200 `{ "shops": [manager shop, ...] }`, shops the caller is a member of |
| POST | `/api/manager/shops` | Manager session | 201 `{ "shop": manager shop }`; the caller becomes its `OWNER` |
| PATCH | `/api/manager/shops/:shopId` | `shop.edit` | 200 `{ "shop": manager shop }` |
| POST | `/api/manager/shops/:shopId/images` | `menu.write` | 201 `{ "url", "contentType", "size" }`; body is the raw image |
| GET | `/api/manager/shops/:shopId/menu-items` | `shop.view` | 200 `{ "items": [...] }` |
| POST | `/api/manager/shops/:shopId/menu-items` | `menu.write` | 201 `{ "item": ... }` |
| PATCH | `/api/manager/shops/:shopId/menu-items/:id` | `menu.write` | 200 `{ "item": ... }` |
| DELETE | `/api/manager/shops/:shopId/menu-items/:id` | `menu.write` | 204, no body |
| GET | `/api/manager/shops/:shopId/members` | `shop.view` | 200 `{ "members": [...] }`, owners first, then by username |
| POST | `/api/manager/shops/:shopId/members` | `members.manage` | 201 `{ "member": ... }` |
| PATCH | `/api/manager/shops/:shopId/members/:userId` | `members.manage` | 200 `{ "member": ... }` |
| DELETE | `/api/manager/shops/:shopId/members/:userId` | `members.manage`, or the caller removing themselves | 204, no body |

The pre-shop routes `/api/menu-items` and `/api/menu-items/:id` no longer exist (404).

Item lists return creation time ascending, then ID ascending; an empty array when the shop has no items. All shop and item reads use `Cache-Control: no-store` so reloads reflect committed edits. Item and shop UUIDs match case-insensitively.

### Roles and permissions (RBAC)
The permission map lives in `apps/api/src/permissions.ts`; routes call `can(role, permission)` and never compare role names directly.

| Permission | OWNER | MANAGER | Covers |
| --- | --- | --- | --- |
| `shop.view` | yes | yes | Shop info (read), item list, member list, leaving the shop |
| `shop.edit` | yes | no | Edit shop info: name, phone, address line, township, region |
| `menu.write` | yes | yes | Create, edit, delete menu items |
| `members.manage` | yes | no | Add members, change roles, remove other members |

Every `/api/manager/shops/:shopId/*` request is checked in this order: live session (401), `:shopId` UUID format (400), **membership** (not a member or no such shop → 404 `NOT_FOUND` "Shop not found.", so non-members cannot tell whether a shop exists), then **permission** (a member whose role lacks it → 403 `FORBIDDEN`; members already know the shop exists).
- Last owner: a shop must keep at least one `OWNER`. Demoting or removing the last one (including the last owner leaving) is 409 `LAST_OWNER`. Database triggers enforce the same rule, so it also holds for direct SQL and for deleting a user account.
- Item PATCH and DELETE match on both item ID and shop ID. An item from a different shop is 404 under this shop's path, so an item cannot be read, changed, or moved through another shop's URL.
- Public `/api/shops/:slug/menu-items/:id` returns 404 for an item that exists but belongs to a different shop.
- A new shop's first `OWNER` is always the signed-in creator. A client-supplied `ownerId`, `shopId`, or `userId` in a body is rejected as an unknown property.

## Write contract

### Signup (POST `/api/signup`)
- Body: `name` (trimmed, 1–80), `username` (trimmed, 3–30 characters of `a-z A-Z 0-9 . - _ @`; stored lowercase), `password` (8–128 characters, not trimmed, must differ from the username ignoring case). Any other property, including `email` or `role`, is rejected.
- The `Origin` header must equal the configured public origin; a missing or different Origin is 403 `INVALID_ORIGIN`. This stops other sites from signing a visitor into an attacker's account (login CSRF).
- Rate limit: 10 requests per client address per 15 minutes (requests that pass the Origin check, valid or not); then 429 `TOO_MANY_REQUESTS` with `Retry-After: 900`. The counter is in memory, per process, and resets on restart. Behind a reverse proxy all clients share the proxy's address until trusted forwarding is configured.
- A taken username (case-insensitive), including one created at the same moment by another request, is 409 `USERNAME_TAKEN` with `fields.username`. This reveals that the username exists; that is inherent to choosing a username, and the rate limit bounds probing.
- On success the server creates the user through a signup-enabled Better Auth instance that is not mounted on HTTP, with an internal `<uuid>@manager.invalid` email, then signs the user in through the normal instance and returns its `Set-Cookie`. The response never includes the password, email, or session token in the body.

### Shops (POST `/api/manager/shops`)
- Name: required, trimmed, 1–120 characters.
- Slug: required, 3–60 characters, lowercase letters and digits separated by single hyphens (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), unique across all shops. A taken slug returns 409 `SLUG_TAKEN` with `fields.slug`. The slug cannot be changed (no edit endpoint), because it is the printed QR address.
- Phone: optional, E.164 (`+` then 7–15 digits, e.g. `+959123456789`). The web form converts local `09…` input; the API accepts only E.164.
- `addressLine` (≤300), `township` (≤80), `region` (≤80): optional trimmed text. Blank text and `null` are stored as null.
- Unknown properties are rejected.

### Shop info (PATCH `/api/manager/shops/:shopId`, `shop.edit`)
- Any nonempty subset of `name`, `phone`, `addressLine`, `township`, `region`, with the same rules as creation. Omitted fields keep their values; blank text or `null` clears an optional field; `name` cannot be cleared.
- `slug` is rejected with `fields.slug` (“The web address cannot be changed; it is printed in QR codes.”). Unknown properties are rejected. `updated_at` is set on success.
- A `MANAGER` gets 403 `FORBIDDEN`; a non-member 404.

### Photo upload (POST `/api/manager/shops/:shopId/images`, `menu.write`)
- Body: the raw file bytes; `Content-Type` must be `image/jpeg`, `image/png`, `image/webp`, `image/gif`, or `image/avif` (anything else, including SVG, is 415). At most 4 MB (413; Vercel itself refuses bodies over 4.5 MB). Empty body or bytes that do not match the declared type (magic-number check) → 400.
- Stored in Neon Object Storage bucket `menu` (`public_read`) under a new key `shops/<shopId>/<uuid>.<ext>`, with `Cache-Control: public, max-age=31536000, immutable`. Response 201 `{ "url": "https://<branch>.storage.<region>.aws.neon.tech/menu/shops/<shopId>/<uuid>.png", "contentType": "image/png", "size": 123 }`. Save it on an item with PATCH `imageUrl`.
- Anyone can GET the object by URL; only the API can write (anonymous `PUT` to the bucket is refused). Non-members get 404, anonymous callers 401.

### Members (under `/api/manager/shops/:shopId/members`)
- POST body: `username` (matched case-insensitively against existing accounts) and `role` (`"OWNER"` or `"MANAGER"`, exact uppercase). Unknown username → 404 `USER_NOT_FOUND` with `fields.username`; already a member → 409 `ALREADY_MEMBER`; other properties are rejected. There are no invitations: the person signs up first.
- PATCH body: `role` only. `:userId` is the Better Auth user ID (not a UUID); unknown → 404.
- DELETE: an `OWNER` may remove anyone; any member may remove themselves (leave). Removing someone else without `members.manage` → 403.

### Menu items (POST/PATCH under a shop)
POST requires `name` and `priceMinor`; omitted `description` and `imageUrl` default to null, omitted dietary flags to `false`, and omitted `spiceLevel` to 0. The shop comes from the URL, never the body. PATCH accepts any nonempty subset of `name`, `description`, `priceMinor`, `imageUrl`, `isHalal`, `isVegetarian`, `isVegan`, and `spiceLevel`; omitted fields retain their values. Explicit null clears only description or image URL.

- Name: trimmed string, 1–120 characters.
- Description: trimmed string up to 2,000 characters or null. Normalize blank text to null.
- Price: JSON integer from 0 through 2,147,483,647; reject strings, fractions, negatives, and null.
- Image URL: trimmed absolute HTTPS URL without credentials, or a same-origin `/api/images/<raster-filename>` path, up to 2,048 characters or null; blank text becomes null. Local filenames must have a supported raster extension, with no decoded separators, hidden names, query strings, or fragments. Other relative paths, protocol-relative URLs, and non-HTTPS external schemes are rejected.
- Uploaded photos: the `url` returned by the upload endpoint is an absolute HTTPS URL in the Neon `menu` bucket and is stored like any other image URL.
- Dietary flags: JSON booleans only; reject strings, numbers, and null. Spice level: JSON integer 0–3.
- `isVegan: true` requires `isVegetarian: true`. When both are in one request the API reports it; a PATCH that changes only one of them is checked against the stored value by a database constraint. Either way the response is 400 `VALIDATION_ERROR` with `fields.isVegan`, and the row is unchanged.
- Reject unknown write properties, including client-supplied IDs, shop IDs, and timestamps.

### All writes
- POST/PATCH require `application/json` with optional UTF-8 charset. The body limit is 32 KiB. DELETE has no JSON payload requirement but uses the same size bound.
- Writes validate the live manager session and reject a supplied Origin that differs from the configured public origin. Unknown, invalid, or expired sessions are denied before validation or ownership checks.
- Writes become successful only after the database operation commits. Concurrent edits are last committed write wins; no versioning feature is included.

## Application errors

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Check the supplied fields.",
    "fields": { "name": "Name is required." }
  }
}
```

`fields` is optional. Do not expose SQL, stack traces, session data, or secrets.

| Status | Meaning |
| --- | --- |
| 400 | Malformed JSON, invalid UUID, or validation failure |
| 401 | Missing, invalid, or expired manager session |
| 403 | Supplied Origin is not trusted for a mutation (signup also requires an Origin); or `FORBIDDEN`: a shop member whose role lacks the permission |
| 404 | Unknown slug; shop not found **or the caller is not a member**; item or member not found in that shop; `USER_NOT_FOUND` when adding a member |
| 409 | `SLUG_TAKEN`; `USERNAME_TAKEN` (signup); `ALREADY_MEMBER`; `LAST_OWNER` (would leave a shop without an owner) |
| 429 | `TOO_MANY_REQUESTS`: signup rate limit; see `Retry-After` |
| 413 | Request body exceeds configured limit (32 KiB JSON; 4 MB photo upload) |
| 415 | Unsupported write content type, or an upload that is not JPEG/PNG/WebP/GIF/AVIF |
| 500 | Unexpected server failure; generic client message |

Authenticate protected routes before applying shop or item operations. Better Auth endpoint responses are not wrapped in this application error shape.
