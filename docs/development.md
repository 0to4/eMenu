# AI-driven development plan

## How to use
Ask the coding agent for one milestone or one bounded task at a time. Each task must include its acceptance criteria. The agent reads AGENT.md and linked contracts, implements the requested slice, exercises it, reports evidence, and stops. This plan is not permission to implement all milestones automatically.

Suggested request format:

> Implement milestone N only. Read AGENT.md and the relevant docs first. State affected boundaries, implement real behavior, verify the listed acceptance criteria, and report changed files, actual verification results, and blockers. Do not begin the next milestone or commit.

## 1. Foundation
Create a pnpm workspace with Vite + React + TypeScript in apps/web and Hono + TypeScript on Node.js in apps/api. Set up the development `/api` proxy, route shells, and shadcn light-theme foundation. Add only components needed by the requested surface. Establish documented dev/build/typecheck commands and example environment names without secrets.

Verification: launch both processes, load the web app, and prove a proxied API request reaches Hono. Run the actual build/typecheck commands. Shell screens are only this milestone's result, not a completed app.

### Current implementation and local commands
Implemented: foundation, SQLite-backed username/password authentication, session-protected manager CRUD, responsive admin list/forms/deletion confirmation, public menu rendering, browser-local menu favorites, client-side public menu search, public item details pages, local-image serving, and a rerunnable 30-item seed. shadcn uses the `radix-nova` preset and Radix primitives. Deployment remains unconfigured.

Requires Node.js 22.13+ and pnpm 12.21.0. Node 22 emits an experimental SQLite warning.

```bash
pnpm install
# Copy apps/api/.env.example to apps/api/.env.
# Replace BETTER_AUTH_SECRET with a cryptographically random secret:
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
pnpm --filter @emenu/api db:migrate
pnpm --filter @emenu/api db:seed
pnpm dev
# In a separate terminal:
pnpm typecheck
pnpm build
```

Web: `http://127.0.0.1:5173`; manager login: `/panel/login`; API: `http://127.0.0.1:3000`. Use the same public hostname consistently for cookies. `/api/health` reports process health, not database readiness.

The API loads ignored `apps/api/.env`. `DATABASE_PATH` optionally overrides `apps/api/data/emenu.sqlite`; relative overrides resolve from `apps/api`. Set `BETTER_AUTH_URL` to the public web origin. If changing `PORT`, update `API_PROXY_TARGET` in `apps/web/.env.local` too. Production requires HTTPS and persistent writable SQLite storage.

`VITE_PUBLIC_MENU_URL` (in `apps/web/.env.local` or the build environment) is the public site address encoded in the manager's menu QR code, e.g. `https://menu.example.com`. Vite bakes it into the bundle at build time, so rebuild after changing it. Production builds require it to be HTTPS, not localhost, and a bare origin with no path; otherwise the QR dialog shows an error instead of a code. In development it falls back to the current page's address with a warning. To scan from a phone during development, open the panel through your computer's LAN address (e.g. `http://192.168.x.x:5173`); loopback addresses are not reachable from another device.

### Manager provisioning
Migrate first. Supply `MANAGER_USERNAME` and `MANAGER_PASSWORD` as environment variables only for `pnpm --filter @emenu/api manager:create`, preferably through a secure prompt or secret manager rather than shell history. Provisioning refuses to overwrite an existing username. The operator command uses an isolated Better Auth instance with signup enabled; the HTTP instance always disables registration. Internal email identifiers are generated under `manager.invalid`; login uses username only. Username validation explicitly allows `@`.

The requested local development account has been provisioned. Its credentials are deliberately absent from committed source and documentation. Use separate credentials before deploying.

### Seed behavior
`apps/api/src/seed.ts` inserts 30 food/drink items with whole-kyat MMK prices. Raster files in `apps/api/images` are sorted naturally by filename and cycled across items. The current ten files supply all 30 items through encoded same-origin `/api/images/...` paths. Seeding fails clearly if no supported local images exist.

Seed rows use deterministic UUIDs and `ON CONFLICT DO NOTHING` within a transaction. Rerunning preserves edits and existing rows; it does not reset a database or remove unrelated menu items. On a fresh database it inserts 30; rerunning inserts zero. The seed applies menu migrations only; `db:migrate` additionally installs Better Auth's schema. Migration 002 upgrades the image constraint and converts only the original remote sample URLs on existing seeded items to local paths, preserving custom images and every other edited field.

### Exercised verification
- `pnpm typecheck` and `pnpm build` pass for both apps.
- Real API smoke: anonymous access 401, invalid credentials 401, public signup denied, valid manager access 200, sign-out 200, revoked/expired session access 401, untrusted Origin 403.
- Browser smoke: anonymous panel redirect, wrong-password feedback, username sign-in, authenticated panel after reload, authenticated login redirect, and sign-out back to login.
- Public menu: 30 actual API items, whole-kyat formatting, loaded local images, no horizontal overflow at 390px width. Simulated fetch failure recovers through retry; simulated empty response and blocked image requests display their respective states.
- Menu favorites: storage helper checks covered malformed JSON, non-array and mixed-type arrays, blocked `getItem`/`setItem`, and stale-ID pruning. Browser checks covered 30 heart toggles with exact labels and `aria-pressed`, immediate in-place updates, reload restoration from `emenu:favorites:v1`, keyboard Enter activation, and a simulated `setItem` failure that kept the selection in-session and showed the notice. Layout stayed within 390px (2 columns) and 1280px (3 columns) viewports.
- Menu search: helper checks covered empty/whitespace queries returning the original array, casing and surrounding whitespace, null descriptions, description-only matches, and literal `.*`, `<b>`, and `[` queries. Browser checks over the 30 seeded items: `noodle` and `  NOODLE  ` both return the same 6 items (including Mohinga via its description), `tamarind` 3, `pizza` and `<b>.*[` show the no-results state with the query as plain text, and Clear search (pointer and keyboard Tab + Enter) restores all 30 in original order with focus back on the input. Typing sent no extra `/api/menu-items` requests. No horizontal overflow at 320, 390, 768 (2 columns) or 1,280px (3 columns), including a long unbroken no-results query.
- Item details API: `GET /api/menu-items/:id` returned 200 for a seeded ID (also in uppercase), 404 `NOT_FOUND` for an unknown UUID, 400 `VALIDATION_ERROR` for `not-a-uuid` and a SQL-injection-shaped ID, and `Cache-Control: no-store` on 200/404.
- Item details browser: clicking the card image area hits the stretched link; the heart still toggles without navigating. Keyboard Tab/Shift+Tab focus draws the card ring and Enter opens the item. Details show the correct name, MMK price, description, and image; refresh on the direct URL reloads it; browser back returns to `/`. Unknown and invalid IDs show “Item not found” with Back to menu. A rejected fetch shows the error with Try again, which recovers. A fired image error shows “Image unavailable” while text and price remain. No horizontal overflow at 320/390 (1 column) or 768/1280px (2 columns). Not exercised: manager-edit propagation (no manager session used) and an item without a description (none seeded).
- Dietary attributes (migration 3): on a `VACUUM INTO` copy of the dev database, migration kept every pre-existing column byte-identical and gave the 30 sample rows 14 vegetarian, 8 vegan, 0 halal; rerunning migrate and seed changed nothing. A renamed sample row stayed unmarked. A fresh database seeded the same values; a second seed inserted zero. On a disposable API (port 3100, throwaway database and manager): 18 checks passed — booleans in responses, POST defaults, rejection of vegan-without-vegetarian, string/number/null flags and spice 4, -1, 1.5, "2"; PATCH partial updates; `isVegetarian: false` on a stored vegan item returned 400 `fields.isVegan` from the database constraint with no SQL in the body and the row unchanged; anonymous POST 401. Browser on a disposable web server (port 5174): the form loads stored values, Vegetarian/Vegan coupling works by keyboard, Space and label click select a spice level, saves persist, and public cards show only marked badges with no overflow at 320/390 (2 columns) or 1280px (3). Arrow-key selection inside the radio group is Radix behaviour that depends on the key being held, which the test tool cannot do; it was not verified.
- Menu QR (#4): 16 address-rule checks passed (production refuses unset, blank, `http://`, localhost/127.0.0.1 also over HTTPS, credentials, paths, queries, `javascript:`, and non-URLs; development falls back with a warning). Headless Chrome over the DevTools protocol, against a disposable API and manager, signed in and opened the dialog with Enter on the trigger. The dialog fit a 390 px viewport, Escape and Close returned focus to “Show menu QR”, and the print sheet was removed on close. Development server, unset address: local-address warning shown; the 390 px screenshot, the 1280 px screenshot, and a `Page.printToPDF` A4 render each decoded with `zbarimg` to exactly the displayed URL; the one-page PDF text was only “Menu” and the URL. Production builds served by `vite preview`: unset → “not configured” error, no code, Print disabled; `http://localhost:5173` → “must use https://” error, no code, Print disabled; `https://menu.example.com` → screen and PDF both decoded to `https://menu.example.com/`, PDF text only “Menu” and the URL. Not exercised: a real phone scan or paper print, cancelling the native print dialog (headless Chrome has none), and the generation-failure state (the library only throws for inputs far longer than any URL the address rules accept).
- Isolated temporary SQLite seed smoke: first run inserted 30, second inserted zero, edited price preserved. Temporary verification database removed.
- Node 22's SQLite experimental warning is expected and is not suppressed.
- Admin API: 35 live behavior checks covered CRUD, validation, JSON/content-type/body-size errors, missing IDs, PATCH omission/null semantics, public visibility, and revoked-session denial. Expired sessions were separately denied for all three mutation methods.
- Admin browser: create, fractional-price rejection, edit, optional field clearing, reload persistence, public visibility, delete cancellation/confirmation, and 390px layout passed. Failed-save, offline, and expired-session scenarios retained drafts; separate-tab reauthentication did not auto-submit. Escape restored focus to the dialog trigger.
- Local image route: byte-identical JPEG responses through the proxy, encoded spaces, HEAD, missing-file 404, and traversal rejection passed. All ten distinct seeded image paths returned images; the browser loaded local images in customer and admin views.
- Isolated old-schema migration smoke preserved edited name/description/price and a custom image, replaced the legacy sample URL, and remained duplicate-free after repeated seed/migration. Temporary databases and created smoke items were removed.

## 2. SQLite and menu API
Resolve currency/locale before price implementation. Add reproducible schema migrations, file-backed SQLite access, API validation, and the menu endpoints from docs/api.md. Public GET can be delivered first. Do not expose mutations until real session authorization from milestone 3 exists; implement protected mutations with that dependency, not with temporary allow-all middleware.

Verification: apply migrations to a disposable local database; read an empty menu and seeded representative records. Confirm ordering, null handling, and database constraints. Mutation verification is completed with milestone 3.

## 3. Manager authentication and protected mutations
Configure Better Auth with the username plugin and real database persistence. Disable public registration, provide a secure operator-only provisioning command, and implement sign-in/sign-out. Complete protected CRUD API handlers with session middleware. Document provisioning and environment usage without actual credentials.

Verification: provision a disposable manager; sign in by username/password; create, update, and delete through the API with the real session cookie. Verify invalid credentials, anonymous writes, expired/revoked sessions, and exposed registration attempts are rejected. Restart the API and confirm saved menu data persists. Never use a fake auth bypass to demonstrate the protected path.

## 4. Manager panel
Build session-aware routing, item listing, create/edit forms, deletion confirmation, and sign-out with real API integration. Implement all relevant states in docs/design.md.

Verification: use a browser to sign in, create, edit, cancel a deletion, confirm a deletion, and sign out. Reload to confirm persisted values. Exercise validation failures, request failures, and session expiry without losing unsaved input. Check keyboard operation and mobile layout.

## 5. Customer menu
Build the public responsive menu from real API data. Show names, descriptions, exact currency formatting, and image URLs/fallbacks without manager controls.

Verification: anonymous browser loads the menu; manager changes appear after public reload; empty database, failed fetch, broken image, long content, and narrow layout remain usable. No authentication is required for reads.

## 6. Acceptance and handoff
Evaluate every requirement ID in docs/requirements.md. Run existing project checks once after integration; exercise the end-to-end path using file-backed SQLite and a real browser. Document the commands and observed results, not just a checklist marked complete.

Keep regression tests focused on permissions, registration denial, price precision, validation, PATCH clearing/omission semantics, and persistence. Avoid snapshotting incidental wording or testing mocked responses as proof of integration. Clean disposable data only from the dedicated verification database.

Production deployment is a separate requested task: first decide the target and public origin, then configure HTTPS, same-origin routing, migrations, secret injection, and manager provisioning. Do not invent deployment credentials or claim production readiness from local checks.
