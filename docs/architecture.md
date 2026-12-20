# Architecture

## Target structure
Implemented structure: Neon Lakebase Postgres for data and Better Auth, Neon Object Storage for uploaded photos, and session- and role-protected mutations.

```text
eMenu/
  AGENT.md
  neon.ts             Neon infrastructure as code (services, buckets, branch policy)
  .neon               Linked Neon org/project/branch (git-ignored)
  docs/
  apps/
    web/              Vite + React: public menu and manager panel
    api/              Hono on Node.js: auth, menu API, uploads
      migrations/postgres/   Versioned SQL, applied by db:migrate
```

Use a pnpm workspace. Keep a single web app: panel and public menu have different routes, not duplicated projects. Use TypeScript throughout. The API talks to Postgres with **node-postgres (`pg`)** through one pool per process (Neon's guidance for long-running Node servers; the `@neondatabase/serverless` driver is for edge/serverless runtimes). Better Auth uses the same pool: its Kysely adapter treats a `pg` Pool as a Postgres dialect. Node.js 22.13+ is required. Do not introduce generic repositories, ORMs, or shared packages without a concrete need.

## Request boundaries
- React calls relative `/api` URLs. Development Vite proxy forwards them to Hono.
- Production is one Vercel project (https://emenu-orpin.vercel.app): the web build is served as static files, and every `/api/*` request is rewritten to one Node Vercel Function (`api/index.ts`) that runs the same Hono app (`apps/api/src/app.ts`) as the local server (`apps/api/src/index.ts`). Same origin, so Better Auth cookies work unchanged. Other paths fall back to `index.html` for client routing. See `vercel.json` and `docs/development.md`.
- Only the API holds database and storage credentials; no Neon variable enters the Vite bundle.
- Hono validates all writes; client validation is feedback, not a security boundary.
- Public reads expose only shop and menu data: no shop IDs, member data, auth records, session tokens, or credentials.
- Hono is the authorization boundary. Manager routes take `:shopId`, look up the caller's `shop_member` row, and check its role against the permission map on every request. The React panel hiding buttons by role is a convenience, not access control.

API source layout (`apps/api/src`): `database.ts` (pg pool, query helpers, transactions, Postgres error helpers), `migrate.ts` (Better Auth schema, then app migrations), `permissions.ts` (roles and the RBAC permission map), `middleware.ts` (session, Origin, JSON, body limit, UUID params, `requireShopPermission`), `shops.ts` (shop routes and validation), `members.ts` (member routes), `menu.ts` (item routes and validation), `media.ts` (photo upload to Object Storage), `signup.ts` (public manager signup), `images.ts` (bundled sample images), `sample-menu.ts` (seed data and the demo shop).

## Neon
- Project in `aws-ap-southeast-1` (Singapore), branch `production`, linked through `.neon`. `neon.ts` declares the services: Postgres (always), Object Storage bucket `menu` (`public_read`), `auth: false` (Better Auth is self-hosted, not Neon Auth). `neon config plan` is the dry run; `neon deploy` applies it and pulls env vars into the repo-root `.env.local`.
- Connections: app traffic uses the **pooled** `DATABASE_URL` (PgBouncer, `-pooler` host). Migrations use `DATABASE_URL_UNPOOLED`, because the pooler (transaction mode) drops session state. `database.ts` pins `sslmode=verify-full` (Neon's URLs say `require`, which pg 8 already treats as verify-full and pg 9 will weaken).
- Resilience: every pooled client has an `error` listener (a dropped connection otherwise crashes Node: Kysely checks clients out without one); TCP keep-alive, a 10 s idle timeout and a 120 s maximum connection lifetime recycle connections before the network or a scaled-to-zero compute cuts them; a read-only query that hits a just-dropped connection is retried once. Writes are never retried.
- On Vercel (Fluid compute) the pool is passed to `attachDatabasePool` so idle clients are released before an instance is suspended. Vercel rejects request bodies over 4.5 MB, hence the 4 MB photo limit.
- Scale to zero: the compute suspends after 5 minutes idle; the first query wakes it (a few hundred ms). Verified: the full end-to-end suite passed after 5½ minutes of idling.
- Object Storage env vars use S3-standard names (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`). They point at the Neon branch's storage host (`…storage….aws.neon.tech`), not an Amazon account.

## Data model

```mermaid
erDiagram
    user ||--o{ shop_member : "is member (CASCADE)"
    shop ||--o{ shop_member : "has member (CASCADE)"
    shop ||--o{ menu_items : "has (CASCADE)"
```

`shop`:

| Field | Storage / rule |
| --- | --- |
| id | `uuid` primary key, generated server-side. Never shown publicly. |
| slug | `text`, unique (`shop_slug_key`), 3–60 chars matching `^[a-z0-9]+(-[a-z0-9]+)*$`. Public URL `/s/<slug>` |
| name | `text`, trimmed, 1–120 characters |
| phone | Nullable E.164 `text` (`^\+[1-9][0-9]{6,14}$`) |
| address_line, township, region | Nullable trimmed `text`, at most 300 / 80 / 80 characters |
| created_at, updated_at | `timestamptz` |

`shop_member` (many-to-many between `shop` and `user`):

| Field | Storage / rule |
| --- | --- |
| shop_id | `uuid`, `REFERENCES shop(id) ON DELETE CASCADE` |
| user_id | `text`, `REFERENCES "user"(id) ON DELETE CASCADE` (`user` is reserved in Postgres; always quote it) |
| role | `shop_role`, a Postgres **ENUM** `('OWNER', 'MANAGER')` |
| created_at | `timestamptz` |

Primary key `shop_member_pkey (shop_id, user_id)`: one membership per person per shop. Index `shop_member_user (user_id)` serves the Shop Board. A PL/pgSQL trigger `shop_member_keep_owner` (BEFORE DELETE OR UPDATE OF role, shop_id) raises `A shop must keep at least one OWNER.` when removing or demoting a shop's last `OWNER`, including through the cascade when a user is deleted (so the last owner's account cannot be deleted), but not when the shop itself is deleted (its row is already gone when the cascade runs). It locks the shop row (`FOR UPDATE`) so two owners demoting each other concurrently cannot leave a shop with none.

`menu_items`:

| Field | Storage / rule |
| --- | --- |
| id | `uuid` primary key, generated server-side |
| shop_id | `uuid`, `REFERENCES shop(id) ON DELETE CASCADE`: deleting a shop deletes its items |
| name | `text`, trimmed, 1–120 characters |
| description | Nullable `text`, trimmed, at most 2,000 characters |
| price_minor | `integer` 0–2,147,483,647 |
| image_url | Nullable `text`, at most 2,048 characters: an absolute `https://` URL (including uploaded photos in the `menu` bucket) or a bundled `/api/images/` path |
| is_halal, is_vegetarian, is_vegan | `boolean`, default `false`; constraint `menu_items_vegan_requires_vegetarian` |
| spice_level | `smallint` 0–3, default 0 |
| created_at, updated_at | `timestamptz` |

Index `menu_items_shop_order (shop_id, created_at, id)` serves each shop's ordered list. Constraints are named so the API can map them: `shop_slug_key` → 409 `SLUG_TAKEN`, `shop_member_pkey` → 409 `ALREADY_MEMBER`, `menu_items_vegan_requires_vegetarian` → 400 `fields.isVegan`, the trigger (SQLSTATE `P0001`) → 409 `LAST_OWNER`. Column aliases in SQL are double-quoted (`AS "priceMinor"`), because Postgres folds unquoted identifiers to lower case. `count(*)` (bigint) is parsed to a JavaScript number.

Use database constraints for required fields and value ranges as well as API validation on mutations. The confirmed currency is MMK. `price_minor` / `priceMinor` stores whole kyat (application exponent 0), not ISO minor units; do not divide by 100. Display uses `en-MM`, MMK currency code, and zero fraction digits.

### Migrations
`pnpm --filter @emenu/api db:migrate` runs over the **direct** connection: first Better Auth's `getMigrations` for the lockfile-pinned version (its `user`, `account`, `session`, `verification` tables), then every `apps/api/migrations/postgres/NNN_*.sql` not yet recorded in `app_migrations`, each in its own transaction. `001_schema.sql` creates the whole app schema above; it replaces the five SQLite migrations (001–005), which built the same end state step by step and live in git history. Add new changes as `002_….sql` and so on; never edit an applied file. Run migrations explicitly, not through a public endpoint, and test them on a Neon branch first (`neon checkout <name> --create`).

## Authentication and authorization
- Better Auth (self-hosted, not Neon Auth) with password authentication and the username plugin; users and sessions live in Neon Postgres. Sign-in UI accepts username and password, not email.
- Verify current official setup: [Hono integration](https://www.better-auth.com/docs/integrations/hono), [username plugin](https://www.better-auth.com/docs/plugins/username), [email/password](https://www.better-auth.com/docs/authentication/email-password).
- Better Auth may require internal email data for provisioning; that does not change the username-only login UI. Confirm required fields from the installed version.
- Keep Better Auth's own registration disabled on the HTTP instance (`disableSignUp`), and verify all exposed registration paths, not only the absence of a signup page. Public manager signup goes through the application route `POST /api/signup` (`apps/api/src/signup.ts`): it validates input, requires a same-site Origin, rate-limits per address, creates the user through a separate signup-enabled Better Auth instance that is never mounted on HTTP, and then signs in through the normal instance so the browser gets a standard session cookie.
- Operators can still provision managers with the local CLI (`manager:create`) through the same signup-enabled instance. No hardcoded default account.
- Every account is a manager who can create shops and becomes `OWNER` of each shop they create. Authorization is per shop and role-based: the role comes from the caller's `shop_member` row, and `can(role, permission)` in `permissions.ts` decides. Non-members get the same 404 as a missing shop; members lacking a permission get 403. There is no global admin role.
- Resolve and validate the Better Auth session on every protected request. `GET /api/manager`, all `/api/manager/shops*` routes, uploads, and item POST/PATCH/DELETE validate the live session. Do not authorize by the mere presence of a cookie or a client-provided role.
- Use Better Auth-managed cookies, trusted-origin protections, and secure production HTTPS settings. Preserve its CSRF protections. No bearer tokens in browser storage.
- Mount auth under `/api/auth/*` with only the methods supported by Better Auth. Keep auth errors in its native format.
- Sign-out invalidates the session. Anonymous initial panel visits redirect to login; a session expiring after the panel loads prompts reauthentication while retaining open drafts in React memory.

## Images and operational boundaries
**Uploaded photos** go to Neon Object Storage bucket `menu` (`public_read`). `POST /api/manager/shops/:shopId/images` (permission `menu.write`) accepts the raw image body with an image `Content-Type`: JPEG, PNG, WebP, GIF, or AVIF, at most 4 MB, and the first bytes must match the declared type (magic-number check), so a renamed non-image or SVG is refused. Each upload gets a new key `shops/<shopId>/<uuid>.<ext>` (never overwritten) with `Cache-Control: public, max-age=31536000, immutable`, written with the S3 client (`forcePathStyle: true`, which Neon requires). The response is the object's public URL `<AWS_ENDPOINT_URL_S3>/menu/<key>`, which the item stores in `image_url`; browsers then load photos directly from Neon. Anyone can read an object by URL; writes need the branch credential, which only the API has (anonymous `PUT` is 403). The endpoint is branch-scoped: a child branch inherits the parent's objects (copy-on-write), and its rows keep pointing at the URLs they were created with. Replaced or deleted photos are not removed from the bucket yet. For heavy traffic, put a CDN in front of the bucket.

**Bundled sample images** in `apps/api/images` are public through GET/HEAD `/api/images/:filename`. The route resolves its directory relative to the source or compiled module, not the process working directory. Decoded path separators, hidden filenames, and non-raster extensions are rejected; only that directory is exposed. Files are streamed by Hono's Node static middleware with `nosniff`. Store these as same-origin `/api/images/...` paths and URL-encode filenames, e.g. `/api/images/images%20(1).jpeg`. Other relative paths and protocol-relative URLs are rejected. External HTTPS image URLs load directly from their host; the API does not fetch or proxy them, and broken URLs render a neutral fallback.

Server configuration: the repo-root `.env.local` (written by `neon env pull`; `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, the four storage variables, branch info) and `apps/api/.env` (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, optional `PORT`). The API scripts load both, `.env.local` first. Both files are git-ignored; `.env.example` files show the shape. No secrets enter Vite client variables. MMK/whole-kyat formatting is fixed by the current product decision.
