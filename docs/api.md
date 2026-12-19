# API contract

## General
Application endpoints use JSON under `/api`. Better Auth owns `/api/auth/*`; use its React client and documented username plugin rather than inventing login endpoints.

The app is multi-shop: every menu item belongs to exactly one shop, and every shop has exactly one owner (a provisioned manager). Public reads address a shop by its **slug**; manager routes address it by its **ID** and check ownership.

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

Manager shop representation adds `id`, `itemCount`, `createdAt`, and `updatedAt`.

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
Implemented: public shop and item reads by slug, manager shop list/create, manager-session-protected item CRUD scoped to an owned shop, manager session endpoint, Better Auth endpoints, and public local-image reads. There is no shop edit or delete endpoint yet.

`GET /api/manager` requires a live Better Auth session and returns 200 `{ "user": { "id": "...", "username": "...", "name": "..." } }`; anonymous, revoked, and expired sessions return 401. Responses are not cached.

Authentication uses `POST /api/auth/sign-in/username`, `GET /api/auth/get-session`, and `POST /api/auth/sign-out` via the Better Auth client. Public signup is disabled in the HTTP server configuration. Auth POST requests with an untrusted Origin are rejected. Username validation permits `@`, letters, digits, underscores, dots, and hyphens; Better Auth normalizes usernames to lowercase.

Local images: `GET` and `HEAD /api/images/:filename` serve raster images from `apps/api/images`. Example: `/api/images/images.jpeg`; filenames with spaces must be URL-encoded, e.g. `/api/images/images%20(1).jpeg`. JPEG, PNG, WebP, GIF, and AVIF extensions are supported. Missing files and unsafe filenames return 404; there is no directory listing or upload endpoint. The same paths work through the Vite `/api` proxy and are stored on seeded menu items.

| Method | Path | Access | Success |
| --- | --- | --- | --- |
| GET | `/api/shops` | Public | 200 `{ "shops": [public shop, ...] }`, by name |
| GET | `/api/shops/:slug` | Public | 200 `{ "shop": public shop }` |
| GET | `/api/shops/:slug/menu-items` | Public | 200 `{ "items": [...] }` |
| GET | `/api/shops/:slug/menu-items/:id` | Public | 200 `{ "item": ... }` |
| GET | `/api/manager/shops` | Manager session | 200 `{ "shops": [manager shop, ...] }`, own shops only |
| POST | `/api/manager/shops` | Manager session | 201 `{ "shop": manager shop }`, owned by the caller |
| GET | `/api/manager/shops/:shopId/menu-items` | Owner of `:shopId` | 200 `{ "items": [...] }` |
| POST | `/api/manager/shops/:shopId/menu-items` | Owner of `:shopId` | 201 `{ "item": ... }` |
| PATCH | `/api/manager/shops/:shopId/menu-items/:id` | Owner of `:shopId` | 200 `{ "item": ... }` |
| DELETE | `/api/manager/shops/:shopId/menu-items/:id` | Owner of `:shopId` | 204, no body |

The pre-shop routes `/api/menu-items` and `/api/menu-items/:id` no longer exist (404).

Item lists return creation time ascending, then ID ascending; an empty array when the shop has no items. All shop and item reads use `Cache-Control: no-store` so reloads reflect committed edits. Item and shop UUIDs match case-insensitively.

### Ownership
- Manager routes first validate the live session, then the `:shopId` UUID (400 if malformed), then that the shop exists **and** `owner_id` is the caller. A shop owned by someone else returns the same 404 `NOT_FOUND` ("Shop not found.") as a missing shop, so the API never confirms another owner's shop ID.
- Item PATCH and DELETE match on both item ID and shop ID. An item from a different shop is 404 under this shop's path, so an item cannot be read, changed, or moved through another shop's URL.
- Public `/api/shops/:slug/menu-items/:id` returns 404 for an item that exists but belongs to a different shop.
- The owner is always the signed-in user. A client-supplied `ownerId` or `shopId` in a body is rejected as an unknown property.

## Write contract

### Shops (POST `/api/manager/shops`)
- Name: required, trimmed, 1–120 characters.
- Slug: required, 3–60 characters, lowercase letters and digits separated by single hyphens (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), unique across all shops. A taken slug returns 409 `SLUG_TAKEN` with `fields.slug`. The slug cannot be changed (no edit endpoint), because it is the printed QR address.
- Phone: optional, E.164 (`+` then 7–15 digits, e.g. `+959123456789`). The web form converts local `09…` input; the API accepts only E.164.
- `addressLine` (≤300), `township` (≤80), `region` (≤80): optional trimmed text. Blank text and `null` are stored as null.
- Unknown properties are rejected.

### Menu items (POST/PATCH under a shop)
POST requires `name` and `priceMinor`; omitted `description` and `imageUrl` default to null, omitted dietary flags to `false`, and omitted `spiceLevel` to 0. The shop comes from the URL, never the body. PATCH accepts any nonempty subset of `name`, `description`, `priceMinor`, `imageUrl`, `isHalal`, `isVegetarian`, `isVegan`, and `spiceLevel`; omitted fields retain their values. Explicit null clears only description or image URL.

- Name: trimmed string, 1–120 characters.
- Description: trimmed string up to 2,000 characters or null. Normalize blank text to null.
- Price: JSON integer from 0 through 2,147,483,647; reject strings, fractions, negatives, and null.
- Image URL: trimmed absolute HTTPS URL without credentials, or a same-origin `/api/images/<raster-filename>` path, up to 2,048 characters or null; blank text becomes null. Local filenames must have a supported raster extension, with no decoded separators, hidden names, query strings, or fragments. Other relative paths, protocol-relative URLs, and non-HTTPS external schemes are rejected.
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
| 403 | Supplied Origin is not trusted for a mutation |
| 404 | Unknown slug, shop not found **or not owned by the caller**, or item not found in that shop |
| 409 | `SLUG_TAKEN`: another shop already uses the slug |
| 413 | Request body exceeds configured limit |
| 415 | Unsupported write content type |
| 500 | Unexpected server failure; generic client message |

Authenticate protected routes before applying shop or item operations. Better Auth endpoint responses are not wrapped in this application error shape.
