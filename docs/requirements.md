# Requirements

## Confirmed scope
- Product: eMenu, a restaurant digital menu.
- Two stakeholders: Menu Manager and Customer.
- Menu Manager can create, read, update, and delete menu items.
- Images use URLs, not uploaded files.
- Customers can read the menu.
- Customers can open a menu item's details page at `/menu/:id` from the public menu (issue #2).
- Menu items carry dietary attributes set by a manager: halal, vegetarian, vegan, and a 0–3 spice level. Customers see them as badges (issue #9). Sample data never marks an item halal.
- Customers can mark menu items as favorites; selections are kept in browser localStorage without an account.
- Customers can search the public menu by item name and description. Search is client-side over the already-loaded items (issue #5).
- Panel and menu use Vite + React and shadcn/ui.
- API uses Hono; persistence uses SQLite.
- Authentication uses Better Auth with username and password.
- Light appearance, based on shadcn, with green and orange.
- Seed command inserts 30 menu items using local files from `apps/api/images`, served through `/api/images/:filename`. Local images replace the earlier remote sample-image source.
- Currency: MMK, displayed as whole kyat. Initial sample data is restaurant food and drinks.

## Implementation defaults
These make the initial build concrete; they are not additional user requirements. Change them only through an explicit documented decision.
- One restaurant, one shared menu. Every provisioned manager can manage the entire menu. No tenant or restaurant ownership model.
- “Menu CRUD” means CRUD of individual food/drink items, not multiple menu collections.
- One Vite app serves the public menu at `/`, item details at `/menu/:id`, sign-in at `/panel/login`, and the protected panel at `/panel`.
- Customers are anonymous; they need no accounts.
- Manager accounts are provisioned by an operator, never through public registration. No manager-management UI.
- Menu fields: name, optional description, price, optional image URL, dietary flags, spice level. No categories, availability flags, allergens, or custom ordering.
- `priceMinor` stores whole kyat in this app (application exponent 0). This is an explicit whole-kyat convention, not the ISO 4217 MMK minor-unit exponent. Do not divide stored prices by 100.
- Stable list order: creation time ascending, then ID ascending. No pagination in the initial scope.
- Successful writes are visible on the next public fetch/reload. No live synchronization requirement.

## Out of scope
Ordering, carts, payments, reservations, table-specific QR codes, scan analytics, uploads, customer authentication, public manager signup, password-reset UI, staff administration, multiple restaurants, analytics, admin or server-side search, fuzzy matching, search history, categories, filters, a separate favorites page, dark mode, and localization. Do not implement them without a new request.

## Acceptance criteria
| ID | Observable behavior |
| --- | --- |
| AUTH-1 | A provisioned manager signs in using username and password and can sign out. Invalid credentials do not create a session. |
| AUTH-2 | Anonymous or expired sessions cannot access protected menu endpoints; direct API requests are denied too. |
| AUTH-3 | A customer cannot create a manager account through an exposed registration endpoint. |
| MENU-1 | A manager creates a valid item; it appears in the panel and public menu and survives API restart. |
| MENU-2 | A manager edits any supported field; saved values appear after reload. |
| MENU-3 | Delete requires confirmation; cancel preserves the item, confirm removes it from both views. |
| MENU-4 | Invalid names, prices, and image URLs are rejected by the API without corrupting stored data. |
| PUBLIC-1 | An anonymous customer sees all menu items without manager controls or sign-in prompts. |
| PUBLIC-2 | Empty menu, fetch failure, and broken image states remain readable and usable on mobile and desktop. |
| DETAIL-1 | An anonymous customer opens an item from the menu grid and sees its persisted image, name, description when present, and whole-kyat price. Direct links and refresh load the same item without authentication; manager edits appear on the next fetch. Back to menu and browser back both return to the menu. |
| DETAIL-2 | A deleted or nonexistent item shows a not-found state with a way back; invalid IDs are rejected by the API with 400 and no internal details. Network failures offer retry; missing or broken images keep the text and price visible. The card link has an accessible name, visible keyboard focus, and works on mobile. |
| DIET-1 | A manager marks an item halal, vegetarian, vegan, and sets a spice level; values persist and appear as badges on the public card after reload. Unmarked attributes show nothing. Vegan without vegetarian, non-boolean flags, and spice levels outside integers 0–3 are rejected with 400 and leave the item unchanged. |
| DIET-2 | Migration keeps all existing item data and starts existing items unmarked, except unrenamed sample rows, which receive their sample values once. Rerunning migrations or the seed changes nothing. Badges have text labels, not colour or icons alone, and cause no horizontal overflow at 320px. |
| QR-1 | A signed-in manager opens “Show menu QR” and closes it by mouse or keyboard, with focus returning to the trigger. The code is generated locally and encodes exactly the displayed URL: `/` on `VITE_PUBLIC_MENU_URL`. Production builds refuse a missing, non-HTTPS, or localhost address with an error and no code. The printed handout contains only the Menu heading, the code, and the URL. The dialog fits a 390px screen. |
| FAV-1 | Every customer menu card has a heart toggle labeled “Add to favorites” or “Remove from favorites” that reports `aria-pressed`, updates immediately, and does not navigate away. |
| FAV-2 | Favorites are restored after reload from `emenu:favorites:v1`; malformed data and storage failures do not crash the app, failures keep the current session's picks with a helpful message, and unavailable item IDs are discarded. |
| SEARCH-1 | An anonymous customer finds items by partial name or description. Matching is a case-insensitive literal substring (not HTML or a regular expression) and ignores surrounding whitespace; items without a description still match by name. An empty or whitespace-only query shows every item in its original order. Typing does not send API requests. |
| SEARCH-2 | The search input has a visible label and works by keyboard. The match count is announced; a query with no matches shows that query and a working Clear search action, distinct from the empty-menu, loading, and fetch-error states. Clearing restores every loaded item in order. No horizontal overflow on mobile. |
| UI-1 | Forms and controls work by keyboard, have accessible names, and show pending, success, and error feedback. |

## Decisions needed at implementation time
- Display locale defaults to `en-MM`; currency is confirmed as MMK with whole-kyat pricing.
- Deployment target and public origin, before production cookie, proxy, and secret configuration.
- The requested development manager is provisioned locally. Before production, provision a separate identity and securely deliver new credentials. Never put real credentials in these documents.
