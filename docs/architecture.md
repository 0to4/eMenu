# Architecture

## Target structure
Implemented structure with SQLite authentication, multi-shop menu persistence, and session- and ownership-protected mutations:

```text
eMenu/
  AGENT.md
  docs/
  apps/
    web/              Vite + React: public menu and manager panel
    api/              Hono on Node.js: auth and menu API
```

Use a pnpm workspace. Keep a single web app: panel and public menu have different routes, not duplicated projects. Use TypeScript throughout. SQLite uses Node's built-in `DatabaseSync` with parameterized queries, foreign keys, WAL, and a five-second busy timeout. Better Auth uses its built-in SQLite/Kysely adapter. Node.js 22.13+ is required; Node 22 reports SQLite as experimental. Do not introduce generic repositories or shared packages without a concrete need.

## Request boundaries
- React calls relative `/api` URLs. Development Vite proxy forwards them to Hono.
- Production serves the web app and reverse-proxies `/api` under one public origin. Deployment details remain undecided.
- Only Hono opens the SQLite database file; it is never served as a static asset.
- Hono validates all writes; client validation is feedback, not a security boundary.
- Public reads expose only shop and menu data: no shop IDs, owner IDs, auth records, session tokens, or credentials.
- Hono is the ownership boundary. Manager routes take `:shopId` and check `owner_id` against the session user on every request; the React panel hiding other shops is not access control.

API source layout (`apps/api/src`): `middleware.ts` (session, Origin, JSON, body limit, UUID params, ownership lookup), `shops.ts` (shop routes and validation), `menu.ts` (menu migrations and item routes), `sample-menu.ts` (seed data and the demo shop).

## Data model

```mermaid
erDiagram
    user ||--o{ shop : "owns (RESTRICT)"
    shop ||--o{ menu_items : "has (CASCADE)"
```

`shop`:

| Field | Storage / rule |
| --- | --- |
| id | Text primary key containing a UUID, generated server-side. Never shown publicly. |
| owner_id | Text, `REFERENCES user(id) ON DELETE RESTRICT`: a user who still owns a shop cannot be deleted |
| slug | Text, unique, 3–60 chars of `a-z`, `0-9`, single hyphens, no leading/trailing hyphen. Public URL `/s/<slug>` |
| name | Text, trimmed, 1–120 characters |
| phone | Nullable E.164 text (`+`, 7–15 digits) |
| address_line, township, region | Nullable trimmed text, at most 300 / 80 / 80 characters |
| created_at, updated_at | UTC ISO 8601 text, server-generated |

Index `shop_owner (owner_id)`.

`menu_items`:

| Field | Storage / rule |
| --- | --- |
| id | Text primary key containing a UUID, generated server-side |
| shop_id | Text, `REFERENCES shop(id) ON DELETE CASCADE`: deleting a shop deletes its items |
| name | Text, trimmed, 1–120 characters |
| description | Nullable text, trimmed, at most 2,000 characters |
| price_minor | Nonnegative integer, at most 2,147,483,647 |
| image_url | Nullable text, absolute HTTPS URL or same-origin `/api/images/` raster path, at most 2,048 characters |
| created_at | UTC ISO 8601 text, server-generated |
| updated_at | UTC ISO 8601 text, server-generated |
| is_halal, is_vegetarian, is_vegan | Integer 0/1, default 0; `is_vegan = 1` requires `is_vegetarian = 1` |
| spice_level | Integer 0–3, default 0 |

Index `menu_items_shop_order (shop_id, created_at, id)` serves each shop's ordered list. Foreign keys are enforced (`PRAGMA foreign_keys = ON` on every connection in `database.ts`).

Use database constraints for nonnegative price and required fields as well as API validation on mutations. The confirmed currency is MMK. `price_minor` / `priceMinor` stores whole kyat (application exponent 0), not ISO minor units; do not divide by 100. Display uses `en-MM`, MMK currency code, and zero fraction digits.

Better Auth owns its user, account, session, verification, and username-plugin schema. `pnpm --filter @emenu/api db:migrate` uses Better Auth's `getMigrations` for the lockfile-pinned installed version and applies the versioned menu SQL. Run migrations explicitly before starting on a new database, not through a public endpoint. Future schema changes require review; do not silently change deployed tables.

Menu migrations are versioned in `menu_migrations` and run once each, in one transaction:
- `002_local_images.sql` rebuilds the table transactionally to extend the image constraint, preserving every row, and replaces only legacy sample-image URLs on deterministic seed rows. A `menu_migrations` marker makes the upgrade run once. Custom manager images and edited item fields are preserved.
- `003_dietary.sql` adds the dietary columns; unrenamed sample rows get their sample values once.
- `004_shops.sql` creates `shop` and rebuilds `menu_items` with `shop_id` (SQLite cannot add a `NOT NULL` foreign-key column in place). If items exist, it first creates the demo shop (`eMenu Demo`, slug `demo`, fixed ID `e6e5a000-0000-4000-8000-000000000001`) owned by the oldest Better Auth user, and assigns every item to it. With items but no user it refuses with a clear message and rolls back, so run `manager:create` first on such a database.

## Authentication and authorization
- Enable Better Auth password authentication and the username plugin. Sign-in UI accepts username and password, not email.
- Verify current official setup: [Hono integration](https://www.better-auth.com/docs/integrations/hono), [username plugin](https://www.better-auth.com/docs/plugins/username), [email/password](https://www.better-auth.com/docs/authentication/email-password).
- Better Auth may require internal email data for provisioning; that does not change the username-only login UI. Confirm required fields from the installed version.
- Disable public registration using supported server configuration. Verify all exposed registration paths, not only the absence of a signup page.
- Provision managers using a local operator-only command through supported Better Auth APIs, with secrets supplied securely. No public provisioning endpoint or hardcoded default account.
- Every provisioned user is a manager who can create shops. Authorization is per shop: a manager can act only on shops whose `owner_id` is their user ID. Another owner's shop returns the same 404 as a missing shop. Revisit this before adding co-managers, staff roles, or any other account type.
- Resolve and validate the Better Auth session on every protected request. `GET /api/manager`, all `/api/manager/shops*` routes, and item POST/PATCH/DELETE validate the live session. Do not authorize by the mere presence of a cookie or a client-provided role.
- Use Better Auth-managed cookies, trusted-origin protections, and secure production HTTPS settings. Preserve its CSRF protections. No bearer tokens in browser storage.
- Mount auth under `/api/auth/*` with only the methods supported by Better Auth. Keep auth errors in its native format.
- Sign-out invalidates the session. Anonymous initial panel visits redirect to login; a session expiring after the panel loads prompts reauthentication while retaining open drafts in React memory.

## Images and operational boundaries
The browser loads same-origin local image paths or external HTTPS URLs directly. The API does not fetch, proxy, or inspect remote images. Broken URLs render a neutral fallback. External image hosts receive visitor requests; do not promise availability or privacy beyond that boundary.

Local raster images in `apps/api/images` are public through GET/HEAD `/api/images/:filename`. The route resolves its directory relative to the source or compiled module, not the process working directory. Decoded path separators, hidden filenames, and non-raster extensions are rejected; only that directory is exposed. Files are streamed by Hono's Node static middleware with `nosniff`. There is no upload endpoint. Store local images as same-origin `/api/images/...` paths and URL-encode filenames, e.g. `/api/images/images%20(1).jpeg`. Only this local path prefix is accepted; arbitrary relative paths and protocol-relative URLs are rejected.

Server configuration uses `DATABASE_PATH`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and optional `PORT`. Defaults place SQLite at `apps/api/data/emenu.sqlite` and use public origin `http://127.0.0.1:5173` locally. The API loads ignored `apps/api/.env`; no secrets enter Vite client variables. MMK/whole-kyat formatting is fixed by the current product decision.

SQLite requires persistent writable storage. Before deployment, confirm the host preserves the database across restarts and releases. Keep the database and its WAL/SHM files outside version control and the web root. Enable foreign keys for each connection and select WAL/busy-timeout settings during persistence implementation. Do not introduce a connection pool intended for PostgreSQL.
