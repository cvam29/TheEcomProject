# SF2: storefront cart

Plan task SF2 "Cart" (`docs/superpowers/plans/2026-11-29-storefront.md`), spec §7.1 (cart), §7.4, §7.5 and §7.2 "Motion". Guest carts only (signed-in carts are SF4); Check out links to `/checkout`, which 404s until SF3. Also the user's decision of 2026-11-29: product cards are tinted by flavour, through one new field on the store API's listing item.

## Try it yourself
1. Bring up the branch's stack and the storefront as in SF1a ("Try it yourself" steps 1 and 2). An API from before this slice has no `options` on listing items, so rebuild it (`docker compose up -d --build`).
2. **Cards:** the home page's Bestsellers and the listing now show each card on its cheapest variant's colour: Whey Protein Isolate chocolate, Pre-Workout Energy citrus. Creatine and Daily Multivitamin stay grey (no Flavour option).
3. **Add to cart:** open Whey Protein Isolate, press **+** (the URL gets `qty=2`), then **Add to cart**. The page comes back as `?Size=1+kg&Flavour=Chocolate&added=1` with "Added to cart  View cart" at the bottom. The header reads **Cart 2**. After about 3.5s the notice fades and `added` leaves the URL, so a reload doesn't show it again. Adding again adds to what is there.
4. **Cart:** `/cart` lists the line on its flavour colour with "1 kg Chocolate, ₹3,499 each", a stepper and Remove. **+** and **−** change the quantity, the line total and the header count (the figures count to the new value), and **−** at 1 removes the line.
5. **Discount:** create `KASRAT10` (Percent 10) in the admin. "NOPE" shows "That code doesn't exist" under the box. "kasrat10" shows "KASRAT10 applied", a "Discount (KASRAT10) −₹…" row and a lower total. Remove takes it off.
6. **Delivering to:** pick Maharashtra and press **Update**: "Includes GST of ₹… (IGST ₹…)". Karnataka (the dev store's state, from its GSTIN) shows CGST and SGST. The blank option removes the note.
7. **Free delivery:** with only Daily Multivitamin (₹599) the aside says "₹400 more for free delivery" over a bar at 599 of 999; past ₹999 it says "You get free delivery" (the bar grows from where it was).
8. **A line that can't be sold:** put BCAA Recovery (stock 0) in the cart through the API (`PUT /store/carts/{id}/lines/{variantId}` with the cart's token from the `sf_cart` cookie). It shows "Out of stock. Remove it to check out" and no total; the aside says "Fix the item marked above before you check out" and Check out is a disabled button until you remove it.
9. **Empty:** a new browser shows "Your cart is empty" with "Shop all supplements", and Cart 0.
10. With JavaScript off, all of the above works through full-page posts and redirects (the state needs **Update**, which is there with JavaScript too).

Screens (`docs/screens/sf2/`): `cart`, `cart-free-delivery-nudge`, `cart-problem` (out-of-stock line and an unknown code), `cart-empty`, `product-added`, `home-cards`, each at `-390` and `-1440`, from Obscura (fallback font). The `-chromium` copies are from Chromium with Anek Latin, the real look. All were taken against the e2e stack (:28080) and its build on :3100.

## Endpoints added
None. One field added:
- `GET /store/products` items: `options`, the options of the variant `priceFrom` comes from (the cheapest; on a tie the first by sort order; `{}` without variants). The cheapest is now ordered `Price, SortOrder` (it was `Price` alone, which left a tie to the database's order). `admin/src/lib/schema.d.ts` and `storefront/src/lib/schema.d.ts` were regenerated from :28080 (one line each).

## Storefront routes added
- `/cart` (`src/app/cart/page.tsx`, actions in `src/app/cart/actions.ts`). `?reset=1` shows "Your cart was reset".
- Add to cart on `/products/[slug]` (`src/app/products/[slug]/actions.ts`); the page also reads `qty` (1 to 99) and `added=1`.

## Files
- New: `src/lib/cart.ts` (+ `cart.test.ts`), `src/app/cart/{page,actions}.ts(x)`, `src/app/products/[slug]/actions.ts`, components `cart-form` (`CartForm`: `useActionState` + `ActionForm`, error under the form, a `Pending` context), `qty-stepper` (`QtyLinks` for the product page, `QtyStepper` for a cart line), `bill`, `added-notice`, `motion/meter-fill`.
- Changed: `src/lib/catalog.ts` (`ProductItem.options`, `getStates()`), `src/components/product-card.tsx` (`tintFor(item.options)`), `header.tsx` (count), `submit-button.tsx` (follows a `CartForm`; only the pressed button shows its pending label), `src/app/layout.tsx` (`cartCount()`), `src/app/products/[slug]/page.tsx` (buy form, quantity, notice), `globals.css` (cart, line, bill, meter, toast, `.qty a`), `src/content/store.ts` (a comment).
- e2e: `cart.spec.ts` (new), `browse.spec.ts` (`cards_are_tinted_by_flavour`; the 44px check covers `/cart`), `helpers.ts` (`addToCart`, `cartRef`, `cartApi`, `cartCount`, `recreateApiWithFreeShippingOver`), `compose.ports.yml` (`SF_FREE_SHIPPING_OVER`, default 999).

## `lib/cart.ts`
- Cookie `sf_cart`: JSON `{id, token}`, httpOnly, `SameSite=Lax`, `Secure` in production, 30 days, path `/`. A value that isn't JSON, or whose id isn't a UUID, counts as no cookie.
- `getCart()`: the guest cart or null (no cookie, bad cookie, 404, or a `Converted`/`Merged` cart). Never creates a cart or writes the cookie. React `cache()`, so the layout and `/cart` share one GET.
- `cartCount()`, `addToCart(variantId, qty)` (creates the cart when there is none or the cookie's is gone or closed, replacing the cookie, then puts current + qty), `setQty`, `setDiscount(code | null)`, `setState(code | null)`, `dropCart()`.
- Each change returns null or the sentence to show. 404 or 409 `cart_closed` drops the cookie and returns `CART_RESET` ("Your cart was reset"); 409 `concurrency` is retried once. A successful change calls `refresh()` (see below).
- `freeDeliveryProgress`, `lineErrorMessage`, `discountErrorMessage` (4 line and 6 discount codes, each with a fallback).

## Test counts
- API: 425 (`dotnet test backend`), 424 before. New: `StoreProducts_ListItem_HasCheapestVariantOptions`.
- Unit: 9 (`pnpm --dir storefront test:unit`), 6 before.
- UI: 51 runs pass, 9 skipped by project (`pnpm --dir storefront test:e2e`): 18 tests in `browse.spec.ts` and 12 in `cart.spec.ts`. `cart_works_with_javascript_off` and `buy_row_sticks_to_the_bottom_on_a_phone` run on the phone; `cart_free_delivery_bar_hidden_when_the_store_has_no_threshold` runs on the desktop, last.
- Admin UI: not run (still hard-wired to the shared `ecom-e2e` project). `pnpm --dir admin lint` passes.

## Deviations from the plan (and why)
- **A cart line's stepper is one form, not two:** −, + and Remove are submit buttons of one form, each posting its new quantity (`name="qty"`). It still needs no JavaScript, and one error shows under the row instead of inside the stepper.
- **The product page's − and + are links** (`?qty=2`), not forms: the quantity is a choice before Add to cart, not a change to the cart, and a link keeps it working without JavaScript. The ends of 1 to 99 are disabled buttons.
- **"Your cart was reset" redirects to `/cart?reset=1`:** the form that hit the closed cart disappears with the cart, so an error in its own state would never be seen.
- **`refresh()` after each successful change:** a change that leaves the cookie alone (any add after the first, a stepper) doesn't re-render the layout on its redirect, so the header count lagged. `send()` in `cart.ts` calls `refresh()` from `next/cache`, so every caller (SF3 and SF4 too) keeps it in step.
- **The free-delivery bar is also hidden when flat shipping is 0** (delivery is always free then), the same rule as the header strip.
- **The GST note is hidden when the GST is 0** (a store without a GSTIN), where the API reports zeros.
- **Cart path params are cast:** the OpenAPI document doesn't declare `{id}`/`{variantId}` on the cart group's routes, so `cart.ts` passes them through one loosely typed helper.
- **The free-delivery test waits out the 60s settings cache** (as `home_without_collections_shows_newest_products` does), after recreating the API with `SF_FREE_SHIPPING_OVER=0`, then recreates it with 999. Desktop only and last, so the stale settings touch no other test.
- **`store.ts`**: only the `NEUTRAL_TINT` comment changed (cards no longer use it as a matter of course). The file isn't in the slice's list.
- **Notice timing:** 0.15s fade (the mock-up's 0.18s isn't one of the spec's three durations); it also turns `visibility: hidden` once faded, so it leaves the accessibility tree.

## Known gaps
- The cart count in the header counts error lines too (the plan's "sum of quantities").
- Two adds at the same instant can lose one (spec §7.4, accepted).
- `/checkout`, `/login` and `/help/*` 404 until their slices; Next's prefetch of those links never settles, so a `networkidle` wait in a script hangs (use `load`).
- The bill's discount row shows the code the API stores (upper case).
- Images on cart lines use the product page's `sizes`, so a 72px tile may load a bigger photo than it needs (the demo has none).

## Notes for the next module (SF3)
- `getCart()`, `dropCart()` (after a 201 from checkout), `Bill` (pass the cart's or the order's totals and `tax`), `CartForm` + `SubmitButton pendingLabel` for Place order, `lineErrorMessage` for 409 `out_of_stock`/`unavailable`, and `getStates()` for the address form are ready. The cart's `stateCode` pre-fills the address state (spec §7.6).
- The cart page's Check out is a `Link` to `/checkout`; it becomes a disabled button while any line has an error.
