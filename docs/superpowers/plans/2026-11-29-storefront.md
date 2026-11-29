# Storefront Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> This repo's own `build-slice` workflow also fits (one slice per task below). It currently hard-codes the foundation spec and the admin mock-up, so pass this plan's Spec and Mock-up paths in the slice text, or give the workflow `spec` and `mock` arguments first.

**Goal:** Add `/storefront`, the shop a customer sees, to the template: browse, cart, guest and customer checkout, order page and account, running against the store API as the supplements store.

**Architecture:** A second Next.js app beside `/admin`, rendered on the server. Every API call comes from the Next.js server (key, shopper IP, customer token and cart token never reach the browser), and every change is a form posted to a Server Action, so it works without JavaScript. What differs per store lives in two places a fork edits: `src/brand/` and `src/content/`.

**Tech Stack:** Next.js 16.4.6 (App Router), React 19.3, TypeScript, pnpm, Tailwind 4.3, `openapi-typescript` + `openapi-fetch`, `motion` (Motion for React), `lucide-react`, Playwright. The same versions as `admin/package.json`. Backend slice: .NET 10, EF Core, xUnit.

**Spec:** `docs/superpowers/specs/2026-11-29-storefront-design.md`. **Mock-up:** `docs/mockups/storefront.html` (screens, copy, CSS and motion to lift). **API contract:** `docs/STOREFRONT.md`.

## Global Constraints

- **Server only:** nothing under `storefront/src/lib/` is imported by a client component; every such file starts with `import "server-only"`. No env var is `NEXT_PUBLIC_`. Env vars are `API_URL`, `API_KEY`, `SITE_URL`.
- **Next.js 16 differs from older versions.** Before writing storefront code, read the relevant guide under `storefront/node_modules/next/dist/docs/` (the rule in `admin/AGENTS.md`).
- **Works without JavaScript:** every change is a `<form>` posted to a Server Action that redirects back. No `<Suspense>` around request-time data, Cache Components off (`admin/DESIGN.md` explains why). Nothing starts hidden in the server HTML.
- **The storefront never decides prices, stock, discounts or tax.** It shows what cart and order responses say.
- **No store names, flavours or attribute keys in component code.** They come from `src/content/store.ts`. No `if (vertical == …)`.
- **Nothing shared by import with `/admin`.** Copy the pattern, not the file path.
- **Look:** the mock-up and spec §7.2. Colours `#eef0eb` chalk, `#ffffff` paper, `#161c52` ink, `#565b7c` muted, `#f5b700` haldi. Anek Latin through `next/font`. Weight 800 only for the page's main heading, the label panel title and the wordmark; 600 elsewhere. Every spacing value a multiple of 4px. 8px radius on controls. Sentence case; headings, labels, buttons and one-line captions end without a full stop.
- **Motion:** `motion/react` in client components under `src/components/motion/` only. One curve `cubic-bezier(.22, 1, .36, 1)`; 0.15s feedback, 0.3s a value changing, 0.4s something arriving; only `opacity`, `transform` and colour; skipped under `prefers-reduced-motion`.
- **Touch targets** at least 44px. Checked at 375, 390, 768, 1024 and 1440 wide with no sideways scroll.
- **Ports:** dev storefront `:3000` (API `:8080`, key `dev-key`); e2e storefront `:3100` (API `:18080`, key `e2e-key`, compose project `ecom-e2e`). The storefront and admin e2e suites share that compose project, so they are not run at the same time.
- **Each slice ends** with a handover in `docs/handover/` (from `TEMPLATE.md`), a walkthrough of its screens in the Obscura browser with screenshots in `docs/screens/sf<n>/`, and a stop for the user to try it.

## Review Focus

Inputs the spec implies but doesn't spell out, most likely to bite first. Each has its test in the task that owns the code.

1. **Place order pressed twice, or Back then Place order again.** One order. The second attempt lands on the cart with "This cart was already checked out", never a second order or an error page. → SF3 `checkout_twice_one_order_and_a_plain_message`
2. **A `next` parameter pointing off-site** (`/login?next=https://evil.example`). Sign-in goes to `/account`; only same-site paths starting with one `/` are followed. → SF4 `login_next_only_follows_same_site_paths`
3. **Garbage or stale cookies** (`sf_cart` that isn't JSON, a cart the API no longer has, an `sf_session` whose refresh token is dead). Treated as no cart and no session; the page renders; the bad cookie is dropped on the next action. → SF2 `garbage_cart_cookie_is_ignored`, SF4 `dead_session_is_signed_out_not_an_error`
4. **A product the mock-up didn't draw:** no variants, no images, an option value with no colour, no attribute carrying a mark. It renders as unavailable with a grey tile and no mark; nothing throws. → SF1 `product_without_variants_or_images_renders`
5. **The API is down, slow or rate-limiting (429).** A plain page saying the shop can't be reached, with a retry link. No stack trace, no blank page, and the typed form values are not lost on a failed post. → SF1 `failure_view_maps_network_5xx_and_429` (unit), SF3 `checkout_field_errors_shown_and_input_kept`

---

## File structure

```
storefront/
  package.json  next.config.ts  tsconfig.json  eslint.config.mjs  playwright.config.ts  .env.local.example  BRANDING.md
  scripts/check-brand.mjs           contrast check for the brand tokens (as admin's)
  src/
    proxy.ts                        refreshes the customer session; sends /account/* without a session to /login
    brand/brand.css  brand/index.ts colours; font and optional logo                       ← a fork edits
    content/store.ts                hero copy, option colours, attribute marks, legal and bank details, help index  ← a fork edits
    content/help/*.md               delivery-and-returns, contact, privacy, terms          ← a fork edits
    lib/api.ts                      the one API client (key, shopper IP, bearer, cart token); failure mapping
    lib/schema.d.ts                 generated by `pnpm gen:api`
    lib/catalog.ts                  cached catalog getters
    lib/cart.ts                     sf_cart cookie and every cart call
    lib/session.ts                  sf_session cookie
    lib/orders.ts                   order detail, cancel, file pass-through
    lib/variants.ts  lib/money.ts   the two pieces of pure logic (unit-tested)
    components/                     header, footer, product-card, product-image, label-panel, price, mark, bill,
                                    qty-stepper, action-form, submit-button, field, notice, steps, order-view
    components/motion/              page-enter, count-to, tint, hero-moment, steps-fill, meter-fill
    app/                            routes, as spec §7.1
  e2e/                              global-setup.ts, helpers.ts, one spec file per slice
backend/                            slice SF0 only
```

---

### Task SF0: API fields and demo data for the storefront

**Spec:** §8 items 3, 4 and 7; §7.8 "Demo data".

**Wait for:** foundation M8.7 (emails) to be committed. It is editing `CartEndpoints.cs` and `StoreOrderEndpoints.cs`, the files this task changes.

**Files:**
- Modify: `backend/Ecom.Api/Features/Catalog/StoreCatalogEndpoints.cs` (`StoreProductItem`), `Features/Carts/CartEndpoints.cs` (`CartLineView`), `Features/Orders/StoreOrderEndpoints.cs` (`OrderLineDto`, and where order lines are created in the place-order path), `Data/OrderLine.cs`, `Data/Seed/PresetSeeder.cs`, `Presets/supplements.json`
- Migration: `OrderLineSnapshot`
- Tests: `backend/Ecom.Api.Tests/StorefrontFieldsTests.cs` (new), `PresetTests.cs`
- Also: `admin/src/lib/schema.d.ts` (`pnpm --dir admin gen:api`), `docs/STOREFRONT.md`, `docker-compose.yml` (`Store__FlatShipping: "79"`, `Store__FreeShippingOver: "999"` for the dev stack only), handover `docs/handover/SF0-storefront-api.md`

**Interfaces:**
- Produces (all additive; nothing is renamed or removed):
  - listing item: `variantCount: number`
  - cart line: `options: { [name]: string }` (the variant's options; `{}` on a `not_found` line)
  - `OrderLine` gains `ProductSlug` (string, `""` on old rows), `Image` (string?, the product's first image URL when the order was placed) and `Options` (jsonb, `{}` on old rows). They are snapshots: later product edits never change them.
  - store order line (guest and customer detail): `productSlug`, `image`, `options`
  - preset file: optional `collections: [{ name, slug, description?, products: [productSlug] }]`, seeded Active in the listed order, idempotent like the rest of the preset
- `supplements.json` becomes the mock-up's catalog: the eight products in `docs/mockups/storefront.html` (`const P`), each variant with real `Size`/`Flavour`/`Pack` options, `Whey Protein Isolate` 2 kg Mango and `BCAA Recovery` with stock 0, the two "Low" variants with stock at their low-stock level, and a `Bestsellers` collection of the four slugs in the mock-up's `COLLECTIONS`. Brand values stay `Demo Nutrition` and a second generic brand; the placeholder store name is not seeded as a brand.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `StoreProducts_ListItem_HasVariantCount` (a two-variant product → 2)
  - `Cart_Line_HasVariantOptions` (`{"Size":"1 kg","Flavour":"Chocolate"}`; a `not_found` line → `{}`)
  - `StoreOrder_Line_SnapshotsSlugImageOptions` (place an order, then rename the product, change its slug, images and the variant's options → the order line is unchanged, on both the guest and `me` routes)
  - `StoreOrder_OldLine_WithoutSnapshot_ReturnsEmptyDefaults`
  - `Preset_Supplements_SeedsBestsellersCollection_InOrder`
  - `Preset_Supplements_VariantsHaveOptions_AndOneIsOutOfStock`
  - `Preset_Collections_RunTwice_NoDuplicates`
- [ ] **2. Run** `dotnet test backend --filter "StorefrontFields|Preset"`. Expected: FAIL (missing members).
- [ ] **3. Implement,** add the migration, and enrich the preset.
- [ ] **4. Run** `dotnet test backend` and `pnpm --dir admin test:e2e`. Expected: all pass. Fix any test that counted the old three preset products.
- [ ] **5. Regenerate** `admin/src/lib/schema.d.ts`; update the shapes and examples in `docs/STOREFRONT.md` from real responses.
- [ ] **6. Write the handover,** commit `feat(sf0): storefront fields on listing, cart and order lines; richer supplements preset`.

---

### Task SF1: Browse

**Spec:** §5, §6 "Rendering", §7.1 (home, listing, product, not found, error), §7.2, §7.3, §7.5, §7.7.

**Files:**
- Create: the `storefront/` app skeleton (copy `admin/`'s config files and trim: no shadcn, no `@base-ui`), `src/brand/*`, `src/content/store.ts`, `src/lib/{api,catalog,variants,money}.ts`, the components and motion components the three screens need, `src/app/{layout,page,not-found,error}.tsx`, `src/app/products/page.tsx`, `src/app/products/[slug]/page.tsx`, `e2e/{global-setup,global-teardown,helpers}.ts`, `e2e/browse.spec.ts`, `src/lib/{variants,money,api}.test.ts`
- Modify: `README.md` (storefront commands)
- Handover: `docs/handover/SF1-browse.md`

**Interfaces:**
- Consumes: SF0's `variantCount` and the richer preset.
- Produces:
  - `api(): Client<paths>`: adds `X-Api-Key`, `X-Client-IP` (first `x-forwarded-for` entry, else `x-real-ip`), and later the bearer and cart token. `cache: "no-store"`.
  - `failureView(error: unknown): { kind: "not-found" | "unreachable" | "rate-limited" | "invalid"; fields: Record<string, string>; code?: string; message: string }`: one place that turns a ProblemDetails or a thrown fetch into what a page shows.
  - `catalog.ts`: `getSettings()`, `getStates()`, `getCategories()`, `getCollections()`, `getAttributes(productType?: string)`, `getProducts(q: ProductQuery)`, `getProduct(slug: string)`. Each is cached for 60 seconds **by its arguments** (Next's function-level data cache, not `fetch`'s header-keyed cache), and the real call inside goes through `api()` so the shopper's IP is still sent. `getProduct` returns `null` on 404.
  - `ProductQuery = { category?, collection?, q?, sort?, page?, minPrice?, maxPrice?, attrs: Record<string, string[]> }`; `parseProductQuery(searchParams, filterKeys)` builds it, keeping only keys `/store/attributes` returned.
  - `variants.ts`: `optionGroups(variants): { name: string; values: string[] }[]` and `resolveVariant(variants, selection: Record<string, string>, changed?: string): Variant` (exact match; else the first variant that has the option just changed, preferring one in stock; else the first variant).
  - `money.ts`: `inr(n: number): string` (`₹12,34,567`, no decimals when whole) and `inr2(n)` (always two decimals).
  - `store.ts`: `store.hero`, `store.tintOption` (`"Flavour"`), `store.optionColours`, `store.mark` (`{ attribute: "diet", values: { Veg: "veg", "Non-veg": "nonveg" } }`), `store.legal`, `store.bank`, `store.help`; `tintFor(options?: Record<string, string>): string` (grey `#b9bdd0` when unknown).
  - Components later slices use: `ProductImage({ image, name, lines, tint })` (photo, or the drawn tub when `image` is null), `LabelPanel`, `Price`, `Mark`, `ActionForm`, `SubmitButton({ pendingLabel })`, `Field`, `Notice`, `PageEnter`, `CountTo`.
  - e2e helpers: `ownerApi()` (admin API as the seeded Owner, for set-up), `noJs(browser)` (a context with JavaScript off).
  - Scripts: `dev` (`next dev --port 3000`), `gen:api`, `check:brand`, `test:unit` (`node --test src/lib/*.test.ts`), `test:e2e`.

**Steps:**
- [ ] **1. Scaffold** the app so `pnpm --dir storefront dev` serves an empty layout on `:3000`, and `pnpm --dir storefront gen:api` writes `schema.d.ts`.
- [ ] **2. Write failing unit tests** (`pnpm --dir storefront test:unit`):
  - `resolveVariant_exact_match`
  - `resolveVariant_missing_combination_falls_back_to_changed_option_in_stock_first`
  - `resolveVariant_single_variant_ignores_selection`
  - `optionGroups_keeps_first_seen_order`
  - `inr_groups_the_indian_way` (`1234567` → `₹12,34,567`; `599` → `₹599`; `inr2(1125.5)` → `₹1,125.50`)
  - `failure_view_maps_network_5xx_and_429` (thrown `TypeError` and 503 → `unreachable`; 429 → `rate-limited`; 404 → `not-found`; a ValidationProblem → `invalid` with `fields.pincode`)
- [ ] **3. Write failing Playwright tests** (`e2e/browse.spec.ts`, phone 390×844 and desktop 1440×900):
  - `home_shows_hero_product_collection_and_category_tree`
  - `home_without_collections_shows_newest_products` (deactivate the collection through `ownerApi()`)
  - `listing_filters_by_attribute_and_category_through_the_url` (tick "Muscle gain" → `?goal=Muscle+gain`, count drops, chip appears, chip removes it)
  - `listing_price_and_sort_params_reach_the_api` (`price_asc` puts the cheapest first)
  - `listing_search_no_results_shows_the_empty_state`
  - `listing_unknown_filter_key_is_ignored_not_an_error` (`?nope=1`)
  - `product_option_links_change_url_price_and_image_tint`
  - `product_out_of_stock_variant_disables_add_to_cart`
  - `product_label_panel_lists_public_attributes_only` (no VIN-style private attribute)
  - `product_without_variants_or_images_renders` (created through `ownerApi()`)
  - `unknown_product_slug_is_the_not_found_page`
  - `browse_works_with_javascript_off` (home → listing → filter with "Apply filters" → product)
  - `shopper_ip_is_forwarded` (as `admin/e2e`'s `client_ip_forwarded`)
  - `no_api_key_in_client_bundles` (grep `.next-e2e/static` for the key's value)
  - `no_sideways_scroll_and_44px_targets` (375, 768, 1024)
  - `reduced_motion_shows_the_final_state_at_once`
- [ ] **4. Run both.** Expected: FAIL. Then implement, lifting markup, CSS and copy from the mock-up.
- [ ] **5. Run** `pnpm --dir storefront lint && pnpm --dir storefront test:unit && pnpm --dir storefront check:brand && pnpm --dir storefront test:e2e`. Expected: all pass.
- [ ] **6. Walk it in Obscura,** write the handover, commit `feat(sf1): storefront browse`. Stop for the user.

---

### Task SF2: Cart

**Spec:** §7.1 (cart), §7.4, §7.5, §7.2 "Motion" (figures count, free-delivery bar).

**Files:**
- Create: `src/lib/cart.ts`, `src/app/cart/{page.tsx,actions.ts}`, `src/app/products/[slug]/actions.ts`, components `bill`, `qty-stepper`, motion `meter-fill`, `e2e/cart.spec.ts`, `src/lib/cart.test.ts`
- Modify: header (cart count), product page (Add to cart, the sticky buy row, the `?added=1` notice)
- Handover: `docs/handover/SF2-cart.md`

**Interfaces:**
- Consumes: `api()`, `failureView`, `ActionForm`, `CountTo`, SF0's cart line `options`.
- Produces:
  - Cookie `sf_cart`: JSON `{ id, token }`, httpOnly, `SameSite=Lax`, `Secure` in production, 30 days.
  - `getCart(): Promise<CartView | null>`: never creates a cart; `null` when there is no cookie, the cookie isn't valid JSON, or the API answers 404. Signed-in shoppers read `/store/me/cart` (from SF4; until then guests only).
  - `cartCount(): Promise<number>` (sum of quantities; 0 without a cart).
  - `addToCart(variantId, qty)`: creates the guest cart on first use, then puts `current + qty`.
  - `setQty(variantId, qty)`, `setDiscount(code | null)`, `setState(code | null)`, `dropCart()`.
  - Every cart call: 404 or 409 `cart_closed` drops the cookie and reports "Your cart was reset".
  - `freeDeliveryProgress(subtotalAfterDiscount: number, over: number): { fraction: number; remaining: number } | null` (`null` when `over` is 0).
  - Message maps (in `cart.ts`): line errors `not_found`, `inactive`, `out_of_stock`, `insufficient_stock` and discount errors `not_found`, `inactive`, `not_started`, `expired`, `used_up`, `min_subtotal`, each to one plain sentence.

**Steps:**
- [ ] **1. Write failing unit tests:** `freeDeliveryProgress_zero_threshold_is_null`, `freeDeliveryProgress_caps_at_one`, `every_line_and_discount_error_code_has_a_message`.
- [ ] **2. Write failing Playwright tests** (`e2e/cart.spec.ts`):
  - `add_to_cart_sets_an_httponly_cart_cookie_and_the_header_count`
  - `adding_the_same_variant_twice_adds_the_quantities`
  - `cart_stepper_changes_quantity_and_zero_removes_the_line`
  - `cart_discount_applies_and_an_unknown_code_explains_itself` (create `KASRAT10` through `ownerApi()`)
  - `cart_state_shows_igst_for_another_state_and_cgst_sgst_for_the_store_state`
  - `cart_out_of_stock_line_shows_the_reason_and_blocks_checkout`
  - `cart_free_delivery_bar_hidden_when_the_store_has_no_threshold`
  - `empty_cart_invites_shopping`
  - `garbage_cart_cookie_is_ignored` (set `sf_cart=not-json`; the cart page renders empty and the next add works)
  - `cart_the_api_no_longer_has_is_replaced_on_the_next_add`
  - `cart_works_with_javascript_off` (add, change quantity, apply a code, pick a state)
  - `buy_row_sticks_to_the_bottom_on_a_phone`
- [ ] **3. Run.** Expected: FAIL. Then implement.
- [ ] **4. Run** lint, unit and e2e. Expected: all pass.
- [ ] **5. Walk it in Obscura,** write the handover, commit `feat(sf2): storefront cart`. Stop for the user.

---

### Task SF3: Guest checkout and the order page

**Spec:** §7.1 (checkout, order routes, the two file routes), §7.5 "Submit feedback", §7.6, §7.7 (bank details).

**Files:**
- Create: `src/lib/orders.ts`, `src/app/checkout/{page.tsx,actions.ts}`, `src/app/orders/[number]/{page.tsx,actions.ts}`, `src/app/orders/[number]/invoice.pdf/route.ts`, `src/app/orders/[number]/upi-qr.svg/route.ts`, components `order-view`, `steps`, motion `steps-fill`, `e2e/checkout.spec.ts`
- Handover: `docs/handover/SF3-checkout.md`

**Interfaces:**
- Consumes: `getCart`, `setState`, `dropCart`, `getStates`, `getSettings`, `store.bank`, `ProductImage`, SF0's order line `productSlug`, `image`, `options`.
- Produces:
  - `placeOrder(formData)`: posts the cart's `checkout`. On 201 drops `sf_cart` and redirects to `/orders/{number}?token={accessToken}&placed=1`. On 400 returns field errors with every typed value kept. On 409 `out_of_stock`, `unavailable` or `discount_invalid` redirects to `/cart` with the reason. On 409 `cart_closed` drops the cookie and redirects to `/cart` with "This cart was already checked out".
  - `getOrder(number, token?)`: guest detail with a token, customer detail without (SF4). `null` on 404.
  - `cancelOrder(number, token?)`: 409 `invalid_transition`, `money_held` and `concurrency` each map to one sentence.
  - `passFile(apiPath): Promise<Response>`: streams the API's PDF or SVG with its content type; 404 stays 404.
  - `OrderView({ order, basePath, guest })`: the whole order page body, reused by `/account/orders/[number]` in SF4.

**Steps:**
- [ ] **1. Write failing Playwright tests** (`e2e/checkout.spec.ts`):
  - `guest_checkout_lands_on_the_order_page_with_the_token_in_the_url`
  - `changing_the_address_state_reprices_the_summary`
  - `checkout_field_errors_shown_and_input_kept` (pincode `12`; the name and street are still filled in)
  - `checkout_out_of_stock_at_the_last_moment_returns_to_the_cart_with_the_reason` (zero the stock through `ownerApi()` after the page loads)
  - `checkout_twice_one_order_and_a_plain_message` (place, go Back, place again; the Owner's order list has one new order)
  - `place_order_button_says_placing_order_while_it_sends`
  - `order_page_upi_shows_the_qr_and_the_pay_link_for_the_balance`
  - `order_page_bank_transfer_shows_the_account_details`
  - `order_page_cash_on_delivery_shows_the_amount_due`
  - `order_page_wrong_token_is_not_found`
  - `guest_can_cancel_a_pending_unpaid_order`
  - `cancel_is_gone_once_a_payment_is_recorded` (record it through `ownerApi()`)
  - `invoice_link_appears_after_shipping_and_the_pdf_downloads_through_the_storefront`
  - `upi_qr_route_is_404_without_the_token`
  - `checkout_works_with_javascript_off`
- [ ] **2. Run.** Expected: FAIL. Then implement.
- [ ] **3. Run** lint, unit and e2e. Expected: all pass.
- [ ] **4. Walk it in Obscura** (place a UPI order, see it in the admin, record the payment, see "Paid"), write the handover, commit `feat(sf3): storefront guest checkout and order page`. Stop for the user.

---

### Task SF4: Accounts

**Spec:** §7.1 (login, register, account routes), §7.4 (session, sign-in, refresh, sign-out), §8 item 2.

**Files:**
- Create: `src/lib/session.ts`, `src/proxy.ts`, `src/app/{login,register}/{page.tsx,actions.ts}`, `src/app/account/page.tsx`, `src/app/account/orders/[number]/…` (page, actions, the two file routes), `src/app/account/addresses/{page.tsx,new/page.tsx,[id]/page.tsx,actions.ts}`, `e2e/account.spec.ts`
- Modify: `lib/api.ts` (bearer), `lib/cart.ts` (use `/store/me/cart` when signed in; `mergeGuestCart()`), header, checkout (saved-address picker)
- Handover: `docs/handover/SF4-accounts.md`

**Interfaces:**
- Consumes: `OrderView`, `getOrder`, `cancelOrder`, `passFile`, `placeOrder`.
- Produces:
  - Cookie `sf_session`: JSON `{ accessToken, refreshToken, expiresAt }`, httpOnly, `SameSite=Lax`, `Secure` in production, 14 days. `getSession()`, `setSession()`, `clearSession()`.
  - `proxy.ts`: when `expiresAt` is within 60 seconds, refresh and rewrite the cookie; if the refresh fails, clear it. `/account/*` without a session redirects to `/login?next=<path>`, except `/account/confirm`, `/account/reset` and `/account/forgot` (SF5).
  - `safeNext(next: string | null): string`: returns `next` only when it starts with one `/` and not `//` or `/\`; otherwise `/account`.
  - `signIn(email, password)`: log in, set the session, call `mergeGuestCart()` (a failed merge never blocks sign-in), drop `sf_cart`. A staff account (the API answers 403 on `/store/me/cart`) is signed out again with "This account can't shop here".
  - `register`: `/auth/register`, then `signIn`. Identity's password errors are shown next to the password field.
  - Checkout for a customer sends `addressId`, or a new `address`.

**Steps:**
- [ ] **1. Write a failing unit test:** `safeNext_rejects_absolute_and_protocol_relative_urls` (`https://evil.example`, `//evil.example`, `/\evil.example` → `/account`; `/checkout` → `/checkout`).
- [ ] **2. Write failing Playwright tests** (`e2e/account.spec.ts`):
  - `register_signs_the_customer_in`
  - `register_weak_password_shows_the_rule_and_keeps_the_email`
  - `login_merges_the_guest_cart_into_the_customer_cart`
  - `login_wrong_password_says_so_and_keeps_the_email`
  - `login_next_only_follows_same_site_paths`
  - `staff_account_cannot_sign_in_to_the_shop`
  - `account_without_a_session_goes_to_login_and_back`
  - `account_lists_orders_newest_first_and_filters_by_status`
  - `guest_order_placed_with_the_same_email_is_not_listed`
  - `another_customers_order_is_not_found`
  - `addresses_add_edit_delete_and_make_default`
  - `checkout_with_a_saved_address`
  - `customer_checkout_lands_on_the_account_order_page`
  - `sign_out_clears_the_session_and_the_cart_is_back_after_signing_in_again`
  - `access_token_about_to_expire_is_refreshed`
  - `dead_session_is_signed_out_not_an_error` (a made-up refresh token)
  - `accounts_work_with_javascript_off` (register, add an address, check out)
- [ ] **3. Run.** Expected: FAIL. Then implement.
- [ ] **4. Run** lint, unit and e2e. Expected: all pass.
- [ ] **5. Walk it in Obscura,** write the handover, commit `feat(sf4): storefront accounts`. Stop for the user.

---

### Task SF5: Email pages, help pages and hand-over to forks

**Spec:** §7.1 (confirm, forgot, reset, help, not found, error), §7.7, §9 slice 5.

**Wait for:** foundation M8.7 (emails).

**Files:**
- Create: `src/app/account/{confirm,forgot,reset}/page.tsx` (+ actions), `src/app/help/[page]/page.tsx`, `src/content/help/{delivery-and-returns,contact,privacy,terms}.md`, `storefront/BRANDING.md`, `e2e/email-pages.spec.ts`
- Modify: `docker-compose.e2e.yml` (`Store__StorefrontUrl`, `Email__CustomerConfirmUrl`, `Email__CustomerResetUrl` → `http://localhost:3100/…`), `register` (ends on "Check your email" if the API now requires a confirmed address), the order page's "we emailed you" line, `docs/STOREFRONT.md` (its opening still says the foundation ships no storefront), `README.md`
- Handover: `docs/handover/SF5-storefront-finish.md`

**Interfaces:**
- Consumes: the foundation's email links: `{Email:CustomerConfirmUrl}?userId=&code=` and `{Email:CustomerResetUrl}?email=&code=`. Compose sets them to `/account/confirm` and `/account/reset`.
- Produces: nothing later tasks use.

**Steps:**
- [ ] **1. Write failing Playwright tests** (`e2e/email-pages.spec.ts`; read mail from the e2e Mailpit API on `:18025`):
  - `forgot_password_emails_a_link_and_the_new_password_works`
  - `forgot_password_for_an_unknown_address_says_the_same_thing`
  - `reset_with_a_bad_code_explains_and_offers_a_new_link`
  - `confirm_link_confirms_the_address`
  - `confirm_with_a_bad_code_explains`
  - `order_email_link_opens_the_guest_order_page`
  - `help_pages_render_their_markdown`; `unknown_help_page_is_not_found`
  - `email_pages_work_with_javascript_off`
- [ ] **2. Run.** Expected: FAIL. Then implement.
- [ ] **3. Run** `pnpm --dir storefront build`, lint, unit, `check:brand` and e2e. Expected: all pass, and the production build has no warnings about client components importing server-only files.
- [ ] **4. Write** `storefront/BRANDING.md` (the two places a fork edits, with a worked example of changing the tint option and the mark for another vertical), update `docs/STOREFRONT.md` and the README.
- [ ] **5. Walk the whole shop in Obscura,** write the handover, commit `feat(sf5): storefront email pages, help pages and fork notes`. Stop for the user.

---

## Not in this plan
- Deploying to Vercel: done per store when it is forked (foundation M9, `FORKING.md`).
- Analytics, cookie banner, JSON-LD and sitemap: at launch, with a domain (spec §3).
- A brand filter, customer-started returns, claiming guest orders, online payment (spec §3).
- The cars and kitchen looks: decided in their forks.
