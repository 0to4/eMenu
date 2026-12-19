# API contract

## General
Application endpoints use JSON under `/api`. Better Auth owns `/api/auth/*`; use its React client and documented username plugin rather than inventing login endpoints.

Public item representation:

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

`priceMinor` is an integer whole-kyat amount for this app: `1200` displays as MMK 1,200, not MMK 12. `isHalal`, `isVegetarian`, and `isVegan` are JSON booleans; `false` means "not marked", not "confirmed not". `spiceLevel` is 0 (not spicy), 1 (mild), 2 (medium), or 3 (hot). A vegan item is always vegetarian. Nullable fields are returned as `null`. Timestamps use UTC ISO 8601 strings.

## Endpoints
Implemented: public menu GET (list and single item), manager-session-protected POST/PATCH/DELETE, manager session endpoint, Better Auth endpoints, and public local-image reads.

`GET /api/manager` requires a live Better Auth session and returns 200 `{ "user": { "id": "...", "username": "...", "name": "..." } }`; anonymous, revoked, and expired sessions return 401. Responses are not cached.

Authentication uses `POST /api/auth/sign-in/username`, `GET /api/auth/get-session`, and `POST /api/auth/sign-out` via the Better Auth client. Public signup is disabled in the HTTP server configuration. Auth POST requests with an untrusted Origin are rejected. Username validation permits `@`, letters, digits, underscores, dots, and hyphens; Better Auth normalizes usernames to lowercase.

Local images: `GET` and `HEAD /api/images/:filename` serve raster images from `apps/api/images`. Example: `/api/images/images.jpeg`; filenames with spaces must be URL-encoded, e.g. `/api/images/images%20(1).jpeg`. JPEG, PNG, WebP, GIF, and AVIF extensions are supported. Missing files and unsafe filenames return 404; there is no directory listing or upload endpoint. The same paths work through the Vite `/api` proxy and are stored on seeded menu items.

| Method | Path | Access | Success |
| --- | --- | --- | --- |
| GET | `/api/menu-items` | Public | 200 `{ "items": [...] }` |
| GET | `/api/menu-items/:id` | Public | 200 `{ "item": ... }`; invalid UUID 400 `VALIDATION_ERROR`; missing item 404 `NOT_FOUND` |
| POST | `/api/menu-items` | Manager session | 201 `{ "item": ... }` |
| PATCH | `/api/menu-items/:id` | Manager session | 200 `{ "item": ... }` |
| DELETE | `/api/menu-items/:id` | Manager session | 204, no body |

Panel and public menu use the list endpoint; editing starts from the fetched list. The customer item details page reads one item from `GET /api/menu-items/:id`, which is public, validates the UUID like the write routes, and returns `Cache-Control: no-store` so manager edits appear on the next load. IDs match case-insensitively. GET returns creation-time ascending, then ID ascending. Return an empty array when no items exist. Use `Cache-Control: no-store` initially so reload reflects committed edits.

## Write contract
POST requires `name` and `priceMinor`; omitted `description` and `imageUrl` default to null, omitted dietary flags to `false`, and omitted `spiceLevel` to 0. PATCH accepts any nonempty subset of `name`, `description`, `priceMinor`, `imageUrl`, `isHalal`, `isVegetarian`, `isVegan`, and `spiceLevel`; omitted fields retain their values. Explicit null clears only description or image URL.

- Name: trimmed string, 1–120 characters.
- Description: trimmed string up to 2,000 characters or null. Normalize blank text to null.
- Price: JSON integer from 0 through 2,147,483,647; reject strings, fractions, negatives, and null.
- Image URL: trimmed absolute HTTPS URL without credentials, or a same-origin `/api/images/<raster-filename>` path, up to 2,048 characters or null; blank text becomes null. Local filenames must have a supported raster extension, with no decoded separators, hidden names, query strings, or fragments. Other relative paths, protocol-relative URLs, and non-HTTPS external schemes are rejected.
- Dietary flags: JSON booleans only; reject strings, numbers, and null. Spice level: JSON integer 0–3.
- `isVegan: true` requires `isVegetarian: true`. When both are in one request the API reports it; a PATCH that changes only one of them is checked against the stored value by a database constraint. Either way the response is 400 `VALIDATION_ERROR` with `fields.isVegan`, and the row is unchanged.
- Reject unknown write properties, including client-supplied IDs and timestamps.
- Enforce JSON content type and a bounded request body sufficient for these fields.
- Validate UUID route parameters. Updates and deletes of missing items return 404.
- Writes become successful only after the database operation commits. Concurrent edits are last committed write wins; no versioning feature is included.
- POST/PATCH require `application/json` with optional UTF-8 charset. The body limit is 32 KiB. DELETE has no JSON payload requirement but uses the same size bound.
- Menu writes validate the live manager session and reject a supplied Origin that differs from the configured public origin. Unknown, invalid, or expired sessions are denied before item validation.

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
| 404 | Valid item ID does not exist |
| 413 | Request body exceeds configured limit |
| 415 | Unsupported write content type |
| 500 | Unexpected server failure; generic client message |

Authenticate protected routes before applying item operations. Better Auth endpoint responses are not wrapped in this application error shape.
