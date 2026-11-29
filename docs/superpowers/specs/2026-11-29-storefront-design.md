# Storefront: Design

**Date:** 2026-11-29
**Status:** Approved by the user 2026-11-29 ("add the spec and also add the storefront in same repo"). Builder check done on the draft (see §11); the same-repo revision has not had one.
**Mock-up:** `docs/mockups/storefront.html`. Open it in a browser and click through. The dashed "Mock controls" box (bottom right) switches sign-in, order status, payment and a stock problem, and lists every screen.

**User decision 2026-11-29:** the storefront lives **in this repo**, as `/storefront` beside `/admin`. It ships with the template, so every store fork starts with it. The dev stack runs it as the supplements store, which is the store the design is drawn for.

**Still Claude's proposal, not yet confirmed:** the look (§7.2) and the placeholder store name "Kasrat".

## 1. Intent

Build the shop a customer sees: browse, add to cart, check out as a guest or a customer, pay by UPI, cash on delivery or bank transfer, and follow the order.

It ships in the template, so each fork starts with a working shop and restyles it. The first store, and the one this design is drawn for, is supplements.

It is the first storefront built on the foundation's API, so it also proves that `docs/STOREFRONT.md` is enough to build one from.

## 2. Goals
- **A shopper on a phone can buy in a few taps:** product → cart → one checkout page → order page with the UPI code.
- **Everything the API offers a shopper is reachable:** catalog with filters, server-side cart, discount codes, GST preview, guest and customer checkout, order page (UPI, invoice, cancel), account (orders, saved addresses).
- **Works without JavaScript**, like the admin. JavaScript only makes it nicer.
- **A fork restyles it by editing two places** (§7.7): the brand tokens, and one store content file. No component code names a store, a flavour or an attribute.
- **The contract holds:** anything the storefront needs that `docs/STOREFRONT.md` doesn't give is written down (§8), not worked around silently.

## 3. Non-goals (v1)
- Three finished storefronts. The cars and kitchen forks start from this one and change it; their layouts are decided in their forks.
- Online payment (no provider yet, foundation §10 item 1). UPI is a QR code and link; staff confirm payment by hand.
- Reviews, wishlists, product recommendations, a blog, multiple languages, multiple currencies.
- Returns started by the customer (foundation M8.6 is skipped for now).
- Claiming past guest orders into an account.
- A brand filter (see §8 item 1).
- Analytics, cookie banners, JSON-LD and a sitemap. They are added at launch, when there is a domain.

## 4. Anti-goals (failure even if it works)
- **The browser calling the store API**, or the API key or a customer token reaching the browser.
- **The storefront deciding prices, stock, discounts or tax.** It shows what the cart and order responses say.
- **A page that is blank or stuck without JavaScript.**
- **`if (vertical == …)` branches.** What differs per store is data in the store content file (§7.7), the same rule as the backend.
- **A design that could be any shop.** The label panel and flavour colours (§7.2) are the point; don't trade them for a component kit.

## 5. Constraints
- **Stack:** Next.js 16 (App Router), TypeScript, pnpm, Tailwind 4, the same versions as `admin/` so one person can work in both. No component library; the storefront needs about a dozen small components.
- **API client:** `openapi-typescript` + `openapi-fetch`, types generated from the store API's `/openapi/v1.json` (`pnpm gen:api`), as in the admin.
- **Where it lives:** `/storefront` in this repo, a second Next.js app beside `/admin` with its own `package.json`. It runs against the dev stack (`docker compose up`, API on `:8080`, key `dev-key`, supplements preset) with `pnpm --dir storefront dev` on `:3000`, and compose sets `Store__StorefrontUrl` to match.
- **Nothing is shared by import between `/admin` and `/storefront`.** The API client set-up and the `ActionForm` pattern are copied, not packaged (foundation non-goal: no shared packages).
- **Hosting:** Vercel. Each store adds a storefront project with root `/storefront`, as it does for `/admin` (foundation §7.6).
- **The API contract is `docs/STOREFRONT.md`.** This spec does not repeat request and response shapes.

## 6. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **B ✅ chosen by the user** | **A storefront inside the template (`/storefront`), forked with each store.** Rendered on the server: all API calls come from the Next.js server, and every change is a form posted to a Server Action (the pattern the admin proved). | Every store starts with a working shop, and carts and checkout can be tried from a UI in this repo. It reverses a foundation non-goal (foundation spec revised 2026-11-29). One layout is the starting point for three very different shops, so everything that differs per store is kept in the two places a fork edits (§7.7). |
| A | A separate Next.js repo per store, built the same way | What the foundation spec asked for until 2026-11-29. Each store designs freely, but each starts from nothing, and the template can't be tried end to end. |
| C | A client-rendered app with a thin proxy to the API | Snappier cart, but it needs JavaScript, keeps cart state in two places, and puts a general proxy to the store API on the public internet. |

**The user picked B** (2026-11-29). Claude had recommended A.

**Rendering:** every page renders per request. Catalog reads are cached for 60 seconds; cart, checkout, order and account calls are never cached. This keeps the cart count in the header correct without JavaScript.

**The catalog cache is keyed on the call's arguments, not on its request headers** (builder check). Next's `fetch` cache includes headers in its key, so caching at the `fetch` level with `X-Client-IP` attached would give every shopper their own cache, and dropping the header would put all cache misses in one shared 120-a-minute bucket. So each catalog getter (`getProducts(params)`, `getProduct(slug)`, …) is wrapped in Next's function-level data cache with `revalidate: 60`, and the real call inside still sends the IP of the shopper who caused the miss. The builder confirms the exact API for Next 16 from the docs bundled in `node_modules/next/dist/docs` before writing it. Fully static catalog pages were rejected because the header's cart count would need a client-side fetch. Cache Components stay off, for the reason in `admin/DESIGN.md` (a form posted without JavaScript loses its result).

## 7. Design

### 7.1 Screens

Routes are fixed where an email link or the contract names them; the rest are Claude's call.

| Route | Shows | API calls |
|---|---|---|
| `/` | Hero with the first product of the first collection and its label panel, "shop by goal" links, the first collection's products, the category tree, delivery and payment facts from settings | `settings`, `categories`, `collections`, `attributes`, `products?collection=` |
| `/products` | Listing. Search params: `category`, `collection`, `q`, `sort`, `page`, `minPrice`, `maxPrice`, and one param per filterable attribute (`goal=Muscle gain`, repeatable), sent on as `attr[goal]=`. Filters are a GET form built from `/store/attributes`. Removable chips for active filters. 24 per page with previous and next links. | `attributes`, `categories`, `products` |
| `/products/[slug]` | Product. Variant picker built from the variants' `options`. The chosen variant lives in the URL (`?Size=1 kg&Flavour=Mango`), so each option is a plain link and the choice can be shared. Price, compare-at price and saving, availability, quantity, Add to cart, description (rendered as HTML), label panel, other products in the category. | `products/{slug}`, `products?category=` |
| `/cart` | Lines with quantity steppers and Remove, line errors, discount code, "Delivering to" state for the GST preview, totals, a progress bar towards free delivery (from `freeShippingOver`; hidden when that is 0), Check out | cart `GET`, `PUT lines`, `PUT/DELETE discount`, `PUT/DELETE state`, `states` |
| `/checkout` | One page: contact, delivery address (a customer picks a saved address or adds one; a guest fills the form), optional buyer GSTIN, payment method, order summary, Place order | cart `GET`, `states`, `settings`, `me/addresses`, cart `checkout` |
| `/orders/[number]?token=` | Guest order page: progress, how to pay (UPI code and link, bank details, or cash on delivery), items, totals with the GST split, address, invoice download once shipped, Cancel while allowed. This is the link emails use (`Store__StorefrontUrl`). | `orders/{number}`, `…/cancel` |
| `/account/orders/[number]` | The same page for a signed-in customer | `me/orders/{number}`, `…/cancel` |
| `/orders/[number]/invoice.pdf`, `/orders/[number]/upi-qr.svg` (and the same under `/account/orders/`) | Route Handlers that pass the file through from the API, since the browser has no key | the matching API file routes |
| `/login`, `/register` | Email and password. Registering signs the customer in straight away (register, then log in, then merge). Once the foundation sends emails (M8.7) and requires a confirmed address, Register ends on "Check your email" instead, which is what the mock-up draws. | `/auth/register`, `/auth/login`, then `me/cart/merge` |
| `/account/confirm?userId=&code=` | Calls the API on the server and shows the result. The path the stack's `Email__CustomerConfirmUrl` already points at. Needs no session. | `/auth/confirmEmail` |
| `/account/forgot`, `/account/reset?email=&code=` | Ask for a link; set a new password. `Email__CustomerResetUrl` already points at the second. Neither needs a session. | `/auth/forgotPassword`, `/auth/resetPassword` |
| `/account` | Order list with a status filter | `me/orders` |
| `/account/addresses`, `…/new`, `…/[id]` | Saved addresses: add, edit, delete, make default | `me/addresses` |
| `/help/[page]` | Delivery and returns, contact, privacy, terms. Markdown files in the repo. | none |
| not found, error | "We can't find that page" with a link to the shop; a plain retry page for API failures | none |

**States each screen must handle** (the mock-up draws most of them; switch them with the mock controls):
- Listing: no results.
- Product: a variant that is out of stock or low; an option combination that doesn't exist (fall back to a variant that has the option just picked).
- Cart: empty; a line with an error (`out_of_stock`, `insufficient_stock`, `inactive`, `not_found`) blocks checkout; a discount error under the code box; free-delivery nudge.
- Checkout: field errors from a 400 next to their fields; a 409 sends the shopper back to the cart with the reason.
- Order: each status, paid and unpaid, each payment method, cancelled; cancel refused (`invalid_transition`, `money_held`) shows "write to us".

### 7.2 Look

The mock-up is the reference. The idea is **the back-of-pack label as the interface**.

- **Label panel:** a product's public attributes set like a printed facts panel: 2px ink border, heavy condensed title, an 8px bar, ruled rows, a 4px closing rule. It appears on the product page and in the home hero, nowhere else. It renders whatever `attributes[]` the API returns, so it follows the store's product type.
- **Colour:** chalk page `#eef0eb`, white surfaces, indigo ink `#161c52` for text, rules and buttons, haldi yellow `#f5b700` only for the saving tag, the cart count and the focus ring. Everything else that is coloured is a flavour.
- **Flavour colours:** a small map in the store content file (§7.7) from a variant's `Flavour` option to a colour (Chocolate, Mango, Kesar pista…). It tints the panel behind the product image and the flavour chips on the product page. Tinting product cards, cart lines and order lines as the mock-up does needs the API change in §8 item 7; without it those tiles are a neutral grey. An unknown flavour is grey.
- **Product images:** real photos from the API's `images[]` on the tinted panel. A product with no image gets the drawn tub from the mock-up, so the shop never shows a broken or empty tile.
- **Type:** Anek Latin (Ek Type, open licence, has ₹), loaded with `next/font`. Headings are set at 75% width. Weight 800 is kept for three things only: the page's main heading, the label panel's title and the wordmark. Section headings and anything bold are 600. Body is normal width, 16px. Sentence case. Tabular figures for prices. Headings, labels, buttons and one-line captions end without a full stop.
- **Veg and non-veg marks:** the legal Indian marks (green dot in a square, brown triangle in a square), always with the word beside them. Which attribute carries a mark, and the mark for each value, comes from the store content file; a store without one shows none.
- **Shape:** 8px radius on every control (buttons, inputs, option chips), 10–16px on panels and image tiles, square corners on the label panel. No shadows on the interface. The only gradient is the shading on the drawn tub, which is an object, not chrome.
- **Spacing:** every margin, padding and gap is a multiple of 4px.
- **Icons:** lucide, 16px, 1.5 stroke, for the few places a word won't fit (minus, plus, remove-filter).
- **Words, not icons,** in the header: Menu, Search, Sign in, Cart.
- **Motion** (Motion for React, `motion/react`, the library the admin uses; client components only). It only answers something, and nothing loops or bounces:
  - a page's blocks fade and rise 8px once when the path changes, top to bottom, at most six, 50ms apart;
  - on the home page the tub settles, its label panel slides in beside it and the rule is drawn (the one composed moment);
  - picking a flavour re-colours the tile and the tub together, and the price counts to the new variant's price;
  - cart figures (line totals, subtotal, total, the header count) count from the old value to the new one, and the free-delivery bar grows from where it was;
  - the order progress bar fills step by step;
  - the mobile menu and the "Added to cart" notice fade and move a few pixels, and buttons press in to 98%.
  - **One curve** (`cubic-bezier(.22, 1, .36, 1)`) and three durations: 0.15s for feedback, 0.3s for a value changing, 0.4s for something arriving. Only `opacity`, `transform` and colour are animated.
  - **Nothing starts hidden in the server HTML**, as in `admin/DESIGN.md`: animations start from effects after hydration, so the page is complete without JavaScript. All of it is skipped under `prefers-reduced-motion`.
- **Tokens:** one CSS file holds the colours and the font (`src/brand/brand.css`, as in the admin), explained for forks in `storefront/BRANDING.md`. Body text and its muted tone must reach 4.5:1 on chalk and on white.
- **Mobile first:** designed at 390px and checked at 375, 768, 1024 and 1440; two-column layouts start at 900px. Touch targets are at least 44px. On a phone the quantity and Add to cart row sticks to the bottom of the screen until the shopper scrolls down to it (CSS `position: sticky`, no JavaScript).

### 7.3 Talking to the API
- **Server only.** One `api()` helper in `src/lib/api.ts` adds `X-Api-Key`, `X-Client-IP` (first `x-forwarded-for` entry), the customer's Bearer token and the cart token. Nothing under `src/lib/api*` is imported by a client component.
- **Env vars:** `API_URL`, `API_KEY`, `SITE_URL`. None is `NEXT_PUBLIC_`.
- **Images:** `next/image` with the API's blob host allowed in `next.config.ts`.

### 7.4 Cart and session
- **Cookies** (httpOnly, `SameSite=Lax`, `Secure` in production):
  - `sf_cart`: the guest cart's `{id, token}`, 30 days (the API's guest cart lifetime).
  - `sf_session`: the customer's access token, refresh token and expiry, 14 days.
- **Guest cart:** created on the first Add to cart. A 404 or 409 `cart_closed` on any cart call drops the cookie; the next add makes a new cart.
- **Add to cart** means "add n to what is there". The API's `PUT lines` *sets* a quantity, so the action reads the cart and puts `current + n`. Two adds at the same instant can lose one; accepted.
- **Sign-in:** log in, then merge the guest cart into `me/cart`, then drop `sf_cart`, then go where the shopper was heading (checkout or account). A failed merge never blocks sign-in.
- **Signed in:** every cart call uses `/store/me/cart`.
- **Refresh:** `src/proxy.ts` refreshes the tokens when the access token is within a minute of expiring, and clears the session if the refresh fails. Pages under `/account` redirect to `/login?next=…` when there is no session, except the confirm, forgot and reset pages. `next` is followed only when it is a path on this site.
- **Sign-out** clears `sf_session`. The customer's cart stays on the server for next time.

### 7.5 Forms and JavaScript
- Every change is a `<form>` posted to a Server Action that redirects back (post, redirect, get). Errors come back through `useActionState`, as in the admin's `ActionForm`.
- Listing filters and search are GET forms. With JavaScript, a ticked filter submits the form at once; without it, the shopper presses "Apply filters".
- Quantity steppers are two small forms (minus and plus), each posting the new quantity.
- The variant picker is links (§7.1).
- "Added to cart": the product page reloads with `?added=1` and shows the notice in the server HTML; with JavaScript it fades after a few seconds.
- The mobile menu and the "Buying for a business?" box are native `<details>`.
- **Submit feedback:** while a form is being sent its button is disabled and says what is happening ("Placing order…", "Saving…"). A failed submit shows the form again with everything the shopper typed, apart from passwords.

### 7.6 Checkout and the order page
- **Place order** posts to the cart's `checkout`. On 201 it drops `sf_cart` (guest) and redirects to `/orders/{number}?token={accessToken}&placed=1` for a guest, or `/account/orders/{number}?placed=1` for a customer. The token is never stored anywhere else, so the page tells a guest to bookmark it.
- **The delivery state** chosen in the cart pre-fills the address form's state, and changing the address state re-prices the summary (it is a `PUT state` on the cart).
- **UPI:** the order page shows the API's QR SVG (through the Route Handler) and `upiLink` as a button. Both always show; the page does not guess whether it is on a phone. (`docs/STOREFRONT.md` suggests link on mobile and QR on desktop. This is a deliberate difference: a shopper on a laptop may pay from the phone in their hand, and one on a phone may pay from another device.)
- **Bank transfer:** the account details are storefront content (§7.7), shown on the order page while money is due.
- **Progress:** four steps (Placed, Confirmed, Shipped, Delivered) from `status`. The store API exposes no dates for them, so none are shown.
- **Cancel:** shown while `status` is `Pending` and nothing is paid. A native `<details>` holds the confirmation, so it needs no JavaScript.

### 7.7 What a fork edits
A fork restyles and refills the storefront through two places and leaves the rest alone. It is the same idea as the backend's `Store/` folder and the admin's `src/brand/`, and it keeps upstream pulls clean.

1. **`src/brand/`:** colours, font and logo (`storefront/BRANDING.md`).
2. **`src/content/store.ts` and the Markdown in `src/content/help/`:** everything the API has no field for:
   - hero headline and sentence;
   - option colours: which variant option tints the tiles, and the colour for each value (supplements: `Flavour`);
   - attribute marks: which attribute shows a mark, and the mark for each value (supplements: `diet`, Veg and Non-veg);
   - legal name, address, licence line (supplements: FSSAI) and support email for the footer (the GSTIN comes from `/store/settings`);
   - bank account details for bank transfer;
   - the four help pages.

The template ships the supplements values as its demo. Component code holds no store name, flavour or attribute key. The store owner must supply the real values before launch; the mock-up's are placeholders.

### 7.8 Tests
- **Stack:** the isolated e2e compose project (`docker-compose.e2e.yml`: its own ports, a throwaway database, a raised rate limit), never the dev database. Playwright starts the storefront on its own port (`:3100`), as the admin's tests start the admin on `:3101`.
- **Demo data:** the supplements preset seeds three products with one flavour and no images, collection or out-of-stock variant, which is not enough to show or test this design. Since the storefront ships with the template, the preset itself is enriched (§9 slice 0): the mock-up's products with Size and Flavour options, one out-of-stock variant and a "Bestsellers" collection (the preset format gains `collections` if it has none). Existing API and admin tests that count preset products are updated in the same slice. Storefront tests create the `KASRAT10` discount and record a payment through the admin API, as the seeded Owner.
- **Playwright**, on a phone-sized and a desktop-sized viewport:
  - browse → filter → product → pick a variant → add → cart → guest checkout → order page shows the UPI code;
  - the same path with JavaScript off;
  - register → log in with a guest cart → the cart is merged → checkout with a saved address → the order is listed in the account;
  - cancel a Pending order; the Cancel control is gone on a paid one;
  - an out-of-stock line blocks checkout.
- **Unit tests** only for the two pieces of real logic: the variant resolver (options → variant, with the fallback) and the Indian money formatter.
- **No API key or token in the browser:** one test greps the built client bundles for `API_KEY`'s value.

## 8. What the storefront needs from the store or the foundation

Found while drawing the mock-up against the real API. None blocks slices 1 to 4.

1. **Brand can't be a filter yet.** `/store/attributes` gives options only for Select attributes, and the preset's `brand` is Text, so there is no list of brands to show. Either the store changes `brand` to a Select in its admin (no code), or the filter is left out. **v1 leaves it out.**
2. **Emails are still being built (foundation M8.7, in progress on 2026-11-29).** Until they land, nobody receives a confirm or reset link or an order email. The API today lets a customer log in without confirming, so Register signs them in directly (§7.1). Slice 5 waits for M8.7, and the order page says "we emailed you" only once M8.7 ships.
3. **The preset seeds no collections.** The home page shows the first active collection; with none, it shows the newest products instead. Slice 0 adds a "Bestsellers" collection to the supplements preset.
4. **The preset's variants have thin options** (for example "250 g Citrus" has `Size` but no `Flavour`). The picker and the flavour colours rely on `options`, so slice 0 fixes them in the preset, and a real store has to enter its options properly in the admin.
5. **No order event dates in the store API.** The progress bar shows status only (§7.6). If dates are wanted later, the foundation would add them to the store order detail.
6. **Password rules** are ASP.NET Identity's defaults (6 characters, upper and lower case, a number, a symbol). The register form states them.
7. **The API doesn't say enough about a variant outside the product page** (builder check). The mock-up tints product cards, cart lines and order lines by flavour, shows "From" on cards with several variants, and shows a thumbnail on order lines. Today:
   - a listing item has `priceFrom` but no variants and no variant count;
   - a cart line has `variantName`, `image` and `productSlug` but no `options`;
   - an order line has no `image`, `productSlug` or `options`.

   **Fixed by a small additive API change first** (§9 slice 0): `variantCount` on listing items, `options` on cart lines, and `image`, `productSlug` and `options` on store order lines (the order line already snapshots names, so `options` and the image URL are snapshotted with it). It is generic, not supplements-specific. **Without it,** the storefront shows those tiles in neutral grey, drops "From", and shows order lines without a picture. It does not fetch a product per card or parse variant names. Claude's recommendation, included in the build order; the user can strike it (§11 item 4).

## 9. Build order

Small slices, each testable from the browser, with a stop after each for the user to try it (the same way the foundation was built).

0. **API and demo data** (in `/backend`): the three additive fields from §8 item 7 with their tests, the enriched supplements preset (§7.8), and the `docs/STOREFRONT.md` update.
1. **Browse:** the `/storefront` app, a README line and compose's `Store__StorefrontUrl`, API client, brand tokens and font, header and footer, home, listing with filters and search, product page with the variant picker and label panel.
2. **Cart:** add to cart, cart page, quantities, discount code, state and GST preview, line errors.
3. **Guest checkout and order page:** checkout form, place order, order page with UPI code, bank details, invoice link and cancel, the two file Route Handlers.
4. **Accounts:** register (signs in directly), log in with cart merge, log out, token refresh, account orders, saved addresses, checkout with a saved address.
5. **Email pages and launch:** confirm-email, forgot and reset password (needs foundation M8.7), help pages, not-found and error pages. The slice ends at **deployable**: a production build that passes, and the env vars documented. It also writes `storefront/BRANDING.md` and updates the opening of `docs/STOREFRONT.md`, which still says the foundation ships no storefront. The Vercel project is created when a store is forked and deployed (foundation M9, `FORKING.md`).

## 10. Left to the builder
- Component names and file layout inside `src/`.
- Exact Tailwind setup for the tokens; the mock-up's CSS can be lifted as is.
- Image sizes and the thumbnail strip on the product page when a product has several images (the mock-up shows one).
- Wording of error messages not drawn in the mock-up, in the mock-up's voice: plain, says what happened and what to do, no apologies.
- Pagination details and the page size.
- How the "Added to cart" notice fades.

## 11. Decisions for the user

**Settled by the user (2026-11-29):** the storefront lives in this repo (§6 B).

**Claude's calls, still open to the user.** Each is cheap to change now and expensive later.

1. **The look:** the label idea, the palette and the type in §7.2.
2. **The name:** "Kasrat" is a placeholder. The real name comes from the API's `Store__Name`; a logo, if there is one, goes in the brand folder.
3. **Product photos:** assumed to exist by launch; drawn tubs fill in until then.
4. **The small API change and richer preset as slice 0** (§8 item 7, §7.8): included, because it now lives in the same repo and makes the mock-up's design real.

**Builder check** (a reviewer read this cold against `docs/STOREFRONT.md`, the mock-up, the admin and the backend code, 2026-11-29). It raised five questions:
- *Flavour tint and thumbnails outside the product page:* a real gap in the API. Written up as §8 item 7 and item 4 above.
- *Catalog cache against `X-Client-IP`:* settled in §6 (cache by arguments, keep the header). Claude's call.
- *Test stack and demo data:* settled in §7.8 (isolated e2e stack; first a seed script, now a richer preset, since the storefront moved into this repo). Claude's call.
- *What happens after Register:* the spec and mock-up disagreed. Settled in §7.1 and §8 item 2 (sign in directly until emails exist). Claude's call.
- *What the Vercel deploy talks to:* settled in §9 slice 5 (ends at deployable; forks deploy it). Claude's call.
