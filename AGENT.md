# eMenu — AI development guide

## Purpose
Build a restaurant digital menu. Menu Managers create, read, update, and delete menu items; Customers read the public menu without signing in.

## Read before working
1. [Requirements](docs/requirements.md) — scope and acceptance criteria.
2. [Architecture](docs/architecture.md) — boundaries, storage, and authentication.
3. [API contract](docs/api.md) — application endpoints and validation.
4. [Design](docs/design.md) — visual direction and UI states.
5. [Development plan](docs/development.md) — ordered implementation and verification.

Implemented: workspace, health endpoint, development proxy, light theme, Neon Lakebase Postgres (via `pg`) for data and Better Auth, Neon Object Storage (bucket `menu`) for uploaded photos, public manager signup at `/panel/signup` (Better Auth's own signup stays disabled) plus operator manager provisioning, multi-shop with role-based access (`shop_member` with roles `OWNER` / `MANAGER`, permission map in `apps/api/src/permissions.ts`: owners manage shop info and members, managers manage the menu; Shop info and Members pages; Shop Board at `/panel` with a New shop placeholder card, shop switcher, public shop directory at `/`, shop menus at `/s/:slug`), authenticated per-shop menu admin CRUD with dietary attributes (halal, vegetarian, vegan, spice level), a printable menu QR code (locally generated, `VITE_PUBLIC_MENU_URL`), public menu reads with client-side search and browser-local favorites, item details pages, a rerunnable 30-item seed, and public local-image serving. UI: panel uses a shadcn Sidebar layout (Sign out always reachable); visitor pages are mobile first with flat tinted cards (tokens in `apps/web/src/index.css`). Seeded images use same-origin `/api/images/...` paths from `apps/api/images`; external HTTPS URLs remain supported. Deployment is not configured.

## Working agreement
- Implement only the task requested by the human. Do not automatically start the next milestone.
- Read relevant code before editing; reuse established patterns. Keep changes small and reviewable.
- Separate confirmed requirements from defaults in docs/requirements.md. Ask before changing product scope, authentication policy, or data ownership.
- If an external API is uncertain, consult official documentation for the installed version. Do not invent Better Auth methods, plugin behavior, or schema.
- Use TypeScript, pnpm, Vite + React, shadcn/ui, Hono, Neon (Lakebase Postgres via `pg`, Object Storage via the S3 client), and Better Auth. No framework substitutions. Follow the installed Neon agent skills (`neon`, `neon-postgres`, `neon-object-storage`) for Neon work.
- Use shadcn components and semantic Tailwind tokens rather than a second component system. “shadcn base” means the standard shadcn visual foundation; it does not mandate the Base UI primitive library.
- Never replace real persistence or authentication with mock success responses. Never store passwords or sessions in localStorage.
- Treat the Hono API as the authorization boundary. A hidden button or a React route guard is not access control.
- Never commit secrets, database credentials, actual manager passwords, or production data. Provide environment variable names with dummy values when setup files are requested.
- Use migrations for schema changes. Never reset a database or delete unrelated code without permission.
- Do not add features, dependencies, abstractions, tests, or documentation unrelated to the requested task.
- Update affected contracts when behavior changes. Report commands actually run, observed results, and remaining blockers; never claim an unperformed check passed.
- Do not commit or push unless explicitly asked.

## Task loop
1. State the requested behavior and affected files; identify missing decisions only when they block safe implementation.
2. Implement one complete vertical slice with real API/database integration where relevant.
3. Run applicable type/build checks and exercise the changed behavior. For UI changes, inspect the actual browser surface at mobile and desktop sizes.
4. Cover plausible regressions: permissions, invalid input, persistence, and failure states. Avoid tests that merely assert source text or mock forwarding.
5. Update relevant docs and report the delivered behavior and verification. Stop at the requested task boundary.

## Definition of done
The requested acceptance criteria pass, API permissions are enforced server-side, data survives restart where applicable, loading/error/empty states work, and no temporary mocks or scaffolding remain in the delivered path.
