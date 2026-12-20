# Design brief

## Direction
Light-only interface, standard shadcn/ui foundation, green primary actions and orange accents. Clear menu content rather than a decorative dashboard. “Base” describes the shadcn foundation, not a required primitive package; record the chosen shadcn preset and primitive base when initializing.

## Tokens
Define colors centrally using shadcn semantic CSS variables and Tailwind theme tokens. Green maps to primary/action and focus treatment; orange maps to secondary highlights, not destructive actions. Use neutral light surfaces, dark readable text, muted supporting text, and a distinct destructive token. Verify contrast in the final palette; do not use pale orange text on white. Use the system sans-serif stack and a consistent spacing scale. No dark-mode toggle.

## Surfaces
### Shop directory `/`
- Page headed “Shops” with “Choose a shop to see its menu.” Responsive cards (1 column, 2 from `sm`, 3 from `lg`), sorted by name. Each card shows the shop name as a stretched link to `/s/:slug` and its township/region (or “View menu”), with the same 3px focus ring as menu cards.
- States: skeleton cards with loading text; “Could not load shops” with Try again; “No shops yet.”

### Shop menu `/s/:slug`
- Mobile-first page headed with the shop's name (from the shop record; do not invent branding). Below it, the address line with township/region (map-pin icon) and a tappable `tel:` phone link when present, then “Food and drinks. All prices in Myanmar kyat (MMK).”
- An unknown slug shows “Shop not found” / “There is no shop at this address.” with “See all shops”.
- Responsive item cards: minimum two columns, three columns at Tailwind's `lg` breakpoint (1,024px); loading placeholders use the same grid. Each card shows an image when supplied, name, optional description, and formatted price. Verified without horizontal overflow at 320px, 390px, 768px, and 1,280px widths.
- Each card's item name is a link to `/s/:slug/menu/:id`, stretched over the whole card; the heart button sits above it and does not navigate. Keyboard focus on the link draws a 2px ring-colour outline, offset 2px outside the card.
- Dietary badges sit under the card header: “Halal” (muted), “Vegetarian” with a leaf or “Vegan” with a sprout (green on accent; vegan replaces vegetarian), and 1–3 flames with “Mild” / “Medium” / “Hot” (orange on secondary, with screen-reader text “Spice level:”). Only marked attributes render; never “Not halal”.
- A heart toggle in each card header uses lucide-react, accessible labels (“Add to favorites” / “Remove from favorites”), and `aria-pressed`. Favorited cards and buttons use the orange secondary treatment; unfavorited cards keep the default treatment. Selections restore synchronously from `emenu:favorites:v2:<slug>` (one list per shop), stale item IDs are pruned within that shop only, and blocked storage shows an in-page notice while keeping the current session's picks.
- Once items load, a labeled “Search the menu” input sits above the grid with the match count below it (“30 items” / “6 of 30 items match”, singular for one item, a polite status). A non-empty query shows a Clear search button next to the input; clearing returns focus to the input. No matches shows “No items match “query”.” with its own Clear search button, never the “No menu items yet.” state. Loading, empty-menu, and fetch-error states show no search input.
- Stable card image proportions; missing or failed images do not hide text or leave broken-image icons.
- No edit controls, customer login, cart, ordering button, category filters, or fabricated reviews.

### Item details `/s/:slug/menu/:id`
- Item name as the page heading (long names wrap), a Back to menu link to `/s/:slug` shown in every state, then image beside price, dietary badges (same as the card), and description from `md` (768px) up, stacked below it. No description renders no description block.
- States: skeleton with accessible loading text; “Could not load this item” with Try again; “Item not found” / “This item isn’t on the menu.” (404, invalid ID, or an item from another shop); failed or missing images show “Image unavailable” without hiding text or price.
- No favorites, edit controls, ordering, or new fields on this page.

### Sign-in `/panel/login`
- Username and password with visible labels, appropriate autocomplete, and a sign-in button. Below the form: “New to eMenu? Create a manager account” linking to `/panel/signup`.
- Generic invalid-credentials message; no account enumeration.
- Disable repeated submission while pending and announce errors accessibly.
- Successful sign-in opens `/panel`; an already authenticated visitor need not sign in again.

### Sign-up `/panel/signup`
- Page headed “Create a manager account”, with “Create an account to add your shops and manage their menus. Customers don’t need an account.”
- Fields, labels above: Your name (`autocomplete=name`), Username (`username`, no autocapitalise or spellcheck, hint with the allowed characters), Password (`new-password`) with an outline Show/Hide button (`aria-pressed`, `aria-controls`) and the hint “At least 8 characters. Use something you don’t use on other sites.”
- Validate on blur and submit, revalidate an errored field while it is corrected, focus the first invalid field. Server field errors (taken username) land on that field with focus. Inputs are read-only, not disabled, while pending so focus can return to them. Keep every entry after a failure.
- Errors in a destructive Alert “Could not create account”: check fields, too many attempts (429), or no connection. Pending button text “Creating account…” plus a screen-reader status.
- Success signs in and replaces the history entry with `/panel`. Already signed in → `/panel`. Footer: “Already have an account? Sign in”.

### Shop Board `/panel`
- Page headed “Your shops”, then “Signed in as …”, then a “Shop board (N)” section: a grid (1 column, 2 from `sm`, 3 from `lg`) of the shops the user is a member of, oldest first. Each card: store icon and name, `/s/<slug>` and the user's role badge, township/region when set, item count, a primary “Manage menu” button (`/panel/shops/:shopId`) and an outline “View” button (public menu).
- The last grid cell is always a **placeholder card**: dashed border, circled plus icon, “New shop”, “Add another restaurant or branch”. It is a real button (keyboard focusable, hover/focus turn it green) that opens the New shop dialog. A manager with no shops sees only this card.
- New shop dialog (`/panel?new=1`, so the switcher can open it): Shop name, Web address (slug; follows the name until edited, hint shows `/s/<slug>` and that it cannot be changed later), Phone (accepts `09 123 456 789`, sent as E.164), Address, Township, Region or state. Validate on blur and submit; a taken slug puts the server message on the slug field, focuses it, and keeps every entry. Success adds the shop and opens its menu manager.
- States: skeleton cards; “Could not load your shops” with Try again.

### Shop menu manager `/panel/shops/:shopId`
- Page headed with the shop name. Toolbar: **shop switcher**, the user's role badge, “View public menu” (`/s/:slug`), “Show menu QR”. Below it, section tabs **Menu** (`/panel/shops/:shopId`), **Shop info** (`/panel/shops/:shopId/info`), and **Members** (`/panel/shops/:shopId/members`), with `aria-current="page"` and a green underline on the active one. “All shops” and “Sign out” sit at the bottom.
- Role badges: Owner is orange-on-secondary with a crown icon; Manager is neutral with a user icon; both always include the text.
- Shop switcher: an outline button with a store icon, the current shop name (truncated), and an up/down chevron; accessible name “Switch shop. Current shop: <name>”. It opens a shadcn DropdownMenu labeled “Your shops” listing every shop the user is a member of (check mark and `aria-current` on the current one), each with the user's role in small muted text, a separator, “All shops”, and “New shop…”. Works by mouse and keyboard (Enter/ArrowDown open, arrows move, Enter selects); fits a 390px screen.
- A shop ID the user is not a member of shows “This shop isn't in your account.” / “It may not exist, or you are not a member of it.” with “All shops”, and no item controls.

### Shop info `/panel/shops/:shopId/info`
- `OWNER`: a form with Shop name, Web address (disabled, “Fixed, because it is printed in QR codes.”), Phone, Address, Township, Region or state — the same hints and validation as the New shop dialog, plus “Leave blank to remove.” on optional fields. Save sends only changed fields; success shows “Shop info saved.” and reloads the form from the stored values (e.g. `09…` → `+959…`). “Undo changes” restores the last saved values and is disabled when nothing changed.
- `MANAGER`: an Alert “Only owners can change shop info” / “As a manager you can manage this shop’s menu. Ask an owner to update these details.” and a read-only list of the same fields (“Not set” when empty). No inputs.

### Shop members `/panel/shops/:shopId/members`
- “Members (N)” with “Owners manage the menu and the people in this shop. Managers manage the menu only. Your role: <badge>”.
- `OWNER` only: an “Add a member” form with Username (hint: they need an eMenu account first) and a Role radio group (Manager — “Manages the menu only.”, default; Owner — “Manages the menu and the people in this shop.”). Errors for unknown or existing members land on the username field with focus. Success shows “Added <name> as manager/owner.” and clears the form.
- Member rows, owners first: name, “(you)”, role badge, `@username`. `OWNER` sees “Make owner” / “Make manager” and “Remove” on other rows. Every member sees “Leave shop” on their own row. The last owner's row has no role or leave/remove button; owners see “Only owner. Make someone else an owner before changing this.”
- Remove and Leave open an AlertDialog naming the person and shop; Cancel is safe. Leaving returns to the Shop Board. Stepping down from owner refetches the user's shops, so owner controls disappear at once.
- The UI hides controls by role only for clarity; the API enforces the same permissions.
- “Show menu QR” opens a Dialog titled “Menu QR code” with a black-on-white QR (4-module quiet zone), the encoded URL as text, Close, and “Print QR code”. The code is generated in the browser. A local or unset address shows a warning (development) or an error with no code and Print disabled (production). It encodes this shop's `/s/<slug>`. Printing shows only a handout: the shop name, a “Menu” heading, a 90 mm code, and the URL; no navigation, dialog controls, or manager details. No “printed” confirmation, because the page cannot know whether printing happened.
- “Menu items (N)” with “Add item”, then a responsive item list with name, price, edit, and delete controls, for this shop only. Prefer readable cards on narrow screens over horizontal overflow.
- Create/edit form: name, optional description, price in whole MMK, optional image URL, a “Dietary information” fieldset (Halal with “only if the ingredients and preparation are halal”, Vegetarian, Vegan; checking Vegan checks Vegetarian, unchecking Vegetarian unchecks Vegan), and a Spice level radio group (Not spicy, Mild, Medium, Hot). The admin list shows the same badges as the public card. Accept a local `/api/images/...` raster path or an external HTTPS URL, with a local example in helper text. Price accepts only whole-kyat integer text from 0 to 2,147,483,647; do not round or truncate decimals. Labels stay above fields. Validate on blur and submit, then revalidate an errored field as it is corrected.
- Use a consistent shadcn Dialog or Sheet form with an accessible title. Preserve entered values after failed saves.
- Confirm deletion in an AlertDialog naming the item. Cancel is safe; pending confirmation cannot issue duplicate deletes.
- Successful writes update/refetch the list. Do not show success before server confirmation.

## State contract
| State | Public menu | Manager panel |
| --- | --- | --- |
| Loading | Skeletons and accessible loading text | Session loading gate, then shop or item skeletons |
| Empty | Directory: “No shops yet.” Shop: “No menu items yet.” | Shop Board: only the New shop placeholder card. Shop: empty state with Add item action |
| Not found | “Shop not found” (unknown slug), “Item not found” | “This shop isn't in your account.” |
| Error | Clear fetch error and retry | List errors offer retry; field and mutation errors retain entered values and the open form/confirmation |
| Ready | Menu cards | Item list and actions |
| Pending | Not applicable to read-only actions | Disable duplicate mutation; show progress |
| Success | Loaded menu content | Updated list and concise save/delete feedback |
| Partial | Keep item text if an image fails | Keep list content and show thumbnail fallbacks; a failed mutation does not erase the list |
| Offline | Fetch failures remain distinguishable from empty results | Persistent connection notice, draft retained in memory, no automatic write retries or false save confirmation |

Session expiration is not a menu-empty state. Prompt sign-in and retain unsaved form values only in memory, never auto-submit them after reauthentication. Reauthentication may use a separate tab; returning to the panel requires an explicit retry/save after session verification.

## Accessibility and interaction
Use semantic headings, labels, keyboard-operable shadcn primitives, visible focus, accessible dialog titles, and focus restoration on close. Associate field errors with inputs and announce async feedback. Do not rely on color alone. Keep primary targets comfortably touchable and respect reduced motion. Use informative image alt text or empty alt text when adjacent item text already supplies the same information. Check narrow mobile and desktop layouts for overflow and long names/descriptions.

## Admin hierarchy and feedback
- The manager's primary task is maintaining menu items. “Add item” is the primary action; edit and delete belong to the named item. No unrelated dashboard metrics.
- Show the actual item count and whole-MMK prices. Use a responsive list with thumbnails and bounded text; mobile actions must remain reachable without horizontal scrolling.
- Begin create/edit with four fields on one screen. Use existing values for edit and empty values for create. Blank optional fields clear their stored values.
- Save changes only on explicit submission. Pending state is immediate, includes accessible busy feedback, and guards against duplicate requests.
- Success is shown only after the API confirms the write; returned items are authoritative even if a later refresh fails. Render concise success feedback near the list/actions rather than a disappearing error toast.
- Delete opens a named AlertDialog with a safe Cancel action. Confirmation waits for the server before removing the item; failed deletion keeps the item and recovery context.
- Dialogs have accessible titles, focus trapping/restoration, and keyboard dismissal when idle. Preserve form input after validation, connection, or session failures.
