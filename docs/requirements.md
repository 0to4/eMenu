# Requirements

## Confirmed scope
- Product: eMenu, a digital menu for **multiple shops** (restaurants or branches).
- Two stakeholders: Menu Manager and Customer.
- Users join shops as members with a role, `OWNER` or `MANAGER` (role-based access control). One user can be in many shops and a shop can have many members. A user sees only shops they are a member of.
- A Menu Manager creates shops from the Shop Board (name, web-address slug, optional phone, address line, township, region) and switches between their shops with a shop switcher.
- `OWNER` and `MANAGER` can both create, read, update, and delete menu items. Only `OWNER` can edit shop info (name, phone, address, township, region; the slug never changes). Only `OWNER` can add members (by existing username), change roles, and remove other members. Any member can leave a shop. Every shop keeps at least one `OWNER`.
- Managers upload item photos (JPEG, PNG, WebP, GIF, AVIF, up to 4 MB); they are stored in Neon Object Storage (public bucket `menu`). External HTTPS image URLs and the bundled sample images also work.
- Customers can read any shop's menu at `/s/:slug`, and find shops in a public directory at `/`.
- Customers can open a menu item's details page at `/s/:slug/menu/:id` from that shop's menu (issue #2).
- Menu items carry dietary attributes set by a manager: halal, vegetarian, vegan, and a 0–3 spice level. Customers see them as badges (issue #9). Sample data never marks an item halal.
- Customers can mark menu items as favorites; selections are kept per shop in browser localStorage without an account.
- Customers can search the public menu by item name and description. Search is client-side over the already-loaded items (issue #5).
- Panel and menu use Vite + React and shadcn/ui.
- API uses Hono; persistence uses Neon Lakebase Postgres (pooled connection for the app, direct for migrations). Better Auth stays self-hosted on the same database (not Neon Auth).
- Authentication uses Better Auth with username and password.
- Anyone can create a manager account at `/panel/signup` (name, username, password). The new manager is signed in and lands on an empty Shop Board. Customers still need no account.
- Light appearance, based on shadcn, with green and orange.
- Seed command inserts 30 menu items into the demo shop (`/s/demo`, with the oldest manager as `OWNER`) using local files from `apps/api/images`, served through `/api/images/:filename`. Local images replace the earlier remote sample-image source.
- Currency: MMK, displayed as whole kyat. Initial sample data is restaurant food and drinks.

## Implementation defaults
These make the initial build concrete; they are not additional user requirements. Change them only through an explicit documented decision.
- Multi-shop with memberships (`shop_member`, roles `OWNER` / `MANAGER`). The creator of a shop becomes its `OWNER`. No invitations, no global admin, no per-item permissions.
- Existing single-menu data moves into one default shop, “eMenu Demo” (`demo`), whose `OWNER` is the oldest provisioned manager (migrations 4–5).
- Shop info is editable by owners; shops cannot be deleted yet. The slug is fixed once created because it is printed in QR codes.
- “Menu CRUD” means CRUD of individual food/drink items, not multiple menu collections.
- One Vite app serves the shop directory at `/`, a shop's menu at `/s/:slug`, item details at `/s/:slug/menu/:id`, sign-in at `/panel/login`, the Shop Board at `/panel`, and a shop's menu manager at `/panel/shops/:shopId`.
- Customers are anonymous; they need no accounts.
- Manager accounts come from public signup (`POST /api/signup`) or the operator CLI (`manager:create`). Better Auth's own registration endpoint stays disabled, so every account gets an internal `…@manager.invalid` email and the same validation. No manager-management UI, no email, no email verification, no password reset.
- Menu fields: name, optional description, price, optional image URL, dietary flags, spice level. No categories, availability flags, allergens, or custom ordering.
- `priceMinor` stores whole kyat in this app (application exponent 0). This is an explicit whole-kyat convention, not the ISO 4217 MMK minor-unit exponent. Do not divide stored prices by 100.
- Stable item order per shop: creation time ascending, then ID ascending. Public shop directory: by name. Shop Board: by creation time. No pagination in the initial scope.
- Successful writes are visible on the next public fetch/reload. No live synchronization requirement.

## Out of scope
Ordering, carts, payments, reservations, table-specific QR codes, scan analytics, image editing or cropping, deleting replaced photos from storage, customer authentication, customer accounts, signup approval or invite codes, email verification, password reset, staff administration, invitations or invite links, roles beyond OWNER/MANAGER, a global admin, shop deletion, slug changes, shop transfer between owners, opening hours, maps, analytics, admin or server-side search, fuzzy matching, search history, categories, filters, a separate favorites page, dark mode, and localization. Do not implement them without a new request.

## Acceptance criteria
| ID | Observable behavior |
| --- | --- |
| AUTH-1 | A provisioned manager signs in using username and password and can sign out. Invalid credentials do not create a session. |
| AUTH-2 | Anonymous or expired sessions cannot access protected shop or menu endpoints; direct API requests are denied too. |
| SHOP-1 | A signed-in manager sees a Shop Board listing only shops they are a member of (name, web address, their role, place, item count, Manage menu, View) plus a “New shop” placeholder card. The creator becomes the new shop's `OWNER`. Creating a shop with a valid name and unique slug opens that shop's menu manager; a taken slug shows an error on the slug field and keeps the other entries. Local `09…` phone input is stored as E.164. |
| SHOP-2 | The shop switcher lists the manager's shops, marks the current one, and switches by mouse or keyboard; it also links to All shops and New shop. It fits a 390px screen. |
| SHOP-3 | A user who is not a member of a shop cannot list, create, change, or delete its items or members, through the UI or direct API calls; such shops return the same 404 as missing ones. Opening such a shop URL in the panel shows “This shop isn't in your account” with no edit controls. |
| RBAC-4 | Only an `OWNER` edits shop info on the Shop info page; saves update the panel heading, switcher, and public page, local `09…` phones are stored as E.164, blank optional fields clear, and the web address is shown locked. A `MANAGER` sees the same info read-only with “Only owners can change shop info”, and gets 403 from the API. Promoting or demoting a member changes this immediately. |
| RBAC-1 | `OWNER` and `MANAGER` can both manage menu items. Only `OWNER` sees and can use Add member, Make owner / Make manager, and Remove; a `MANAGER` gets 403 for those API calls and sees the member list read-only with only Leave shop. |
| RBAC-2 | An `OWNER` adds an existing account by username with a role; an unknown username or an existing member shows an error on the username field. Removing a member or leaving asks for confirmation; Cancel changes nothing. A user who steps down from `OWNER` loses the owner controls immediately. |
| RBAC-3 | A shop always keeps at least one `OWNER`: demoting, removing, or leaving as the last one is refused (409 `LAST_OWNER`, no button in the UI), and the database refuses it for direct SQL and user deletion too. Roles other than exactly `OWNER` / `MANAGER` are rejected. |
| SHOP-4 | Migrations 4–5 keep every existing item's and shop's data, turn each former owner into an `OWNER` member, assign pre-shop items to the demo shop of the oldest manager, and leaves no broken foreign keys. With items but no manager it refuses and rolls back completely. Rerunning migrations or the seed changes nothing. |
| AUTH-3 | Better Auth's own `/api/auth/sign-up/email` stays refused and creates no user; the only registration path is `POST /api/signup`. |
| SIGNUP-1 | A visitor creates a manager account at `/panel/signup` with name (1–80), username (3–30 of letters, digits, `.`, `-`, `_`, `@`), and password (8–128, not equal to the username). Success signs them in and opens the Shop Board, which shows only the New shop placeholder. A signed-in visitor opening the page goes to `/panel`. Login and signup pages link to each other. |
| SIGNUP-2 | A taken username (any letter case) shows an error on the username field with focus there, and keeps the other entries. Invalid fields are flagged on blur and on submit, with focus on the first one. Extra fields such as `email` or `role` are rejected. Requests without this site's Origin are refused (403). More than 10 attempts per 15 minutes from one address get 429 with `Retry-After`. The password is stored only as a hash. |
| MENU-1 | A manager creates a valid item; it appears in the panel and public menu and survives API restart. |
| MENU-2 | A manager edits any supported field; saved values appear after reload. |
| MENU-3 | Delete requires confirmation; cancel preserves the item, confirm removes it from both views. |
| MENU-4 | Invalid names, prices, and image URLs are rejected by the API without corrupting stored data. |
| PUBLIC-1 | An anonymous customer finds a shop in the directory at `/` and sees all of that shop's menu items, its name, address, and tappable phone at `/s/:slug`, without manager controls or sign-in prompts. An unknown slug shows “Shop not found” with a link to all shops. |
| PUBLIC-3 | Visitor pages are mobile first: a sticky top bar, one-column item list cards on phones (2 columns from 640px, 3 from 1,024px), sticky menu search, and a shop header card with Call, Directions (Google Maps link) and Share; buttons without data are hidden. The directory shows shop cards with item count, View menu, Call and Directions, and a shop search. No horizontal overflow at 320px. |
| PANEL-1 | The panel uses a sidebar layout. Sign out is on screen without scrolling at every size: in the sidebar footer on desktop and in the top-bar account menu (and the slide-in sidebar) on phones. The phone sidebar opens and closes by keyboard and returns focus to its toggle. |
| PUBLIC-2 | Empty menu, fetch failure, and broken image states remain readable and usable on mobile and desktop. |
| DETAIL-1 | An anonymous customer opens an item from the menu grid and sees its persisted image, name, description when present, and whole-kyat price. Direct links and refresh load the same item without authentication; manager edits appear on the next fetch. Back to menu and browser back both return to the menu. |
| DETAIL-2 | A deleted or nonexistent item, or an item opened under a different shop's URL, shows a not-found state with a way back; invalid IDs are rejected by the API with 400 and no internal details. Network failures offer retry; missing or broken images keep the text and price visible. The card link has an accessible name, visible keyboard focus, and works on mobile. |
| DIET-1 | A manager marks an item halal, vegetarian, vegan, and sets a spice level; values persist and appear as badges on the public card after reload. Unmarked attributes show nothing. Vegan without vegetarian, non-boolean flags, and spice levels outside integers 0–3 are rejected with 400 and leave the item unchanged. |
| DIET-2 | Migration keeps all existing item data and starts existing items unmarked, except unrenamed sample rows, which receive their sample values once. Rerunning migrations or the seed changes nothing. Badges have text labels, not colour or icons alone, and cause no horizontal overflow at 320px. |
| QR-1 | A signed-in manager opens “Show menu QR” and closes it by mouse or keyboard, with focus returning to the trigger. The code is generated locally and encodes exactly the displayed URL: that shop's `/s/:slug` on `VITE_PUBLIC_MENU_URL`. Production builds refuse a missing, non-HTTPS, or localhost address with an error and no code. The printed handout contains only the shop name, a Menu heading, the code, and the URL. The dialog fits a 390px screen. |
| FAV-1 | Every customer menu card has a heart toggle labeled “Add to favorites” or “Remove from favorites” that reports `aria-pressed`, updates immediately, and does not navigate away. |
| FAV-2 | Favorites are restored after reload from `emenu:favorites:v2:<slug>`, one list per shop, so pruning one shop's stale IDs never touches another shop's picks; malformed data and storage failures do not crash the app, failures keep the current session's picks with a helpful message, and unavailable item IDs are discarded. |
| SEARCH-1 | An anonymous customer finds items by partial name or description. Matching is a case-insensitive literal substring (not HTML or a regular expression) and ignores surrounding whitespace; items without a description still match by name. An empty or whitespace-only query shows every item in its original order. Typing does not send API requests. |
| SEARCH-2 | The search input has a visible label and works by keyboard. The match count is announced; a query with no matches shows that query and a working Clear search action, distinct from the empty-menu, loading, and fetch-error states. Clearing restores every loaded item in order. No horizontal overflow on mobile. |
| NEON-1 | The app runs on Neon: `db:migrate` creates Better Auth's and the app's schema on the direct connection and is a no-op when rerun; the seed is rerunnable. Sign-in, signup, sessions, shops, members, items, constraints, and the last-owner trigger work against Neon. A dropped database connection never crashes the API, and the app keeps working after the compute scales to zero. |
| UPLOAD-1 | A member with `menu.write` uploads a photo from the item form; it is stored in the public `menu` bucket under a new key, the item saves its public URL, and anyone can load it straight from Neon. Wrong types (incl. SVG), non-image bytes, files over 4 MB, non-members, and anonymous callers are refused; anonymous writes to the bucket are refused. |
| UI-1 | Forms and controls work by keyboard, have accessible names, and show pending, success, and error feedback. |

## Decisions needed at implementation time
- Display locale defaults to `en-MM`; currency is confirmed as MMK with whole-kyat pricing.
- Deployment target and public origin, before production cookie, proxy, and secret configuration.
- The requested development manager is provisioned locally. Before production, provision a separate identity and securely deliver new credentials. Never put real credentials in these documents.
