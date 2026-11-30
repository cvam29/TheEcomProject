# SF3: storefront guest checkout and order page

Plan task SF3 "Guest checkout and the order page" (`docs/superpowers/plans/2026-11-29-storefront.md`), spec §7.1 (checkout, the order routes, the two file routes), §7.5 "Submit feedback", §7.6 and §7.7 (bank details). Guest checkout only; a signed-in customer's checkout and `/account/orders/[number]` are SF4. No backend change.

## Try it yourself
1. Bring up the branch's stack and the storefront as in SF1a ("Try it yourself" steps 1 and 2). Orders send emails (M8.7): open Mailpit at http://localhost:8025.
2. Put Daily Multivitamin in the cart and press **Check out**. `/checkout` has Contact (Email), Delivery address (name, mobile, street, area, city, PIN code, State with **Update**), "Buying for a business? Add a GSTIN" (a `<details>`), Payment (one card per method the store takes, the first chosen) and, on the right from 900px, "Your order" with the lines, the totals and **Place order**.
3. **State:** a state picked in the cart's "Delivering to" is already chosen. Pick Maharashtra and press **Update**: the summary reads "Includes GST of … (IGST …)", Karnataka gives CGST and SGST. What you typed stays.
4. **Errors:** type PIN code `12` and press Place order: the browser stops it (pattern). The API's own messages show under each field when the browser lets a value through (e.g. a phone of letters: "Enter a valid phone number"), and the form keeps every value.
5. **Place order** (it reads "Placing order…" while it sends). You land on `/orders/{number}?token=…&placed=1`: "Order placed. We sent the details to …", "Order 10xx", "Placed on 30 Nov 2026", the progress (Placed filled; after a client navigation the bar fills), how to pay, Items, Cancel this order, Summary with the GST split, "Delivering to", and "Bookmark this page…". The header's cart count is 0 and the `sf_cart` cookie is gone. Mailpit has the confirmation, whose **View your order** opens this page.
6. **How to pay:** UPI shows "Pay ₹… by UPI" with the QR code (from `/orders/{n}/upi-qr.svg?token=…`) and **Pay ₹… in a UPI app** (`upi://…`). Bank transfer shows the account from `src/content/store.ts` and "Use “Order {n}” as the reference." Cash on delivery: "Pay ₹… on delivery, Keep the cash ready for the courier".
7. **Admin:** open the order in the admin (http://localhost:3001/orders), record a successful payment for part of the total and reload the order page: the amounts read the balance, and Cancel is replaced by "Need to cancel? This order is already paid, so write to help@demostore.example…". Record the rest: "Paid. ₹… received by UPI."
8. **Cancel:** on a new unpaid order, "Cancel this order" opens; **Yes, cancel the order** gives "This order was cancelled. Nothing is owed on it." and the progress is gone. If staff record a payment while the box is open, the button answers "A payment is recorded on this order. Write to help@demostore.example to cancel it and get a refund".
9. **Invoice:** mark the order Confirmed, then Shipped in the admin: "Tax invoice, Invoice INV…, dated …" with **Download invoice (PDF)** (`/orders/{n}/invoice.pdf?token=…`, through the storefront).
10. **Back, then Place order again:** Back from the order page lands on the empty cart. A checkout form still open in another tab answers "This cart was already checked out" on `/cart`; no second order is made.
11. **Last-moment stock:** with the checkout open, set the variant's stock to 0 in the admin, then Place order: `/cart` says "Something sold out while you were checking out" and marks the line.
12. `/orders/{n}` without the token, with a wrong one, or an unknown number is the "We can't find that page" 404. So are the two file routes.
13. With JavaScript off all of it works through full-page posts (Update, Place order, Cancel).

Screens (`docs/screens/sf3/`), the walkthrough (a UPI order placed on the storefront, seen and paid in the admin, then "Paid" on the storefront's guest link): `checkout`, `order-placed-upi`, `order-paid` at `-390` and `-1440` from Obscura (fallback font), the same names with `-chromium` from Chromium with Anek Latin, and `admin-orders-1440-chromium`, `admin-order-1440-chromium`, `admin-order-paid-1440-chromium`. The admin steps ran in Chromium both times: Obscura stays on the admin's login page after Log in (the admin ran as `next dev`); the storefront's forms (Update, Place order) worked in Obscura. Taken against the e2e stack (:28080), the storefront's e2e build on :3100 and the admin on :3201; no page errors.

## Endpoints added
None (no backend change). Uses `POST /store/carts/{id}/checkout`, `PUT /store/carts/{id}/state`, `GET /store/orders/{number}?token=`, `POST /store/orders/{number}/cancel?token=`, `GET /store/orders/{number}/invoice.pdf?token=`, `GET /store/orders/{number}/upi-qr.svg?token=`, `/store/states`, `/store/settings`.

## Storefront routes added
- `/checkout` (`src/app/checkout/page.tsx`, action `placeOrder` in `actions.ts`). Without a cart, with an empty one or with a line that can't be bought it redirects to `/cart`.
- `/orders/[number]?token=` (`src/app/orders/[number]/page.tsx`, action `cancelOrderAction` in `actions.ts`): the path the order emails use (`{Store:StorefrontUrl}/orders/{number}?token={accessToken}`). `placed=1` shows "Order placed".
- `/orders/[number]/invoice.pdf` and `/orders/[number]/upi-qr.svg` (Route Handlers): 404 without `token`, otherwise the API's file passed through.
- `/cart?checkout={code}`: why Place order came back (`out_of_stock`, `unavailable`, `discount_invalid`, `cart_closed`).

## Files
- New: `src/lib/orders.ts`, `src/app/checkout/{page.tsx,actions.ts}`, `src/app/orders/[number]/{page.tsx,actions.ts}`, `src/app/orders/[number]/invoice.pdf/route.ts`, `src/app/orders/[number]/upi-qr.svg/route.ts`, components `checkout-form` (client: `CheckoutForm`, `CheckoutState`), `order-view` (`OrderView`, `MiniLines`), `steps`, `motion/steps-fill`.
- Changed: `src/lib/cart.ts` (`checkoutCart`, `CheckoutBody`, from the interrupted run), `src/app/cart/page.tsx` (the `?checkout=` notices), `src/app/globals.css` (`.line.sm`, `.cols2`, `.pick`, `.panel summary`, `.steps`, `.upi`, `.qr`).
- e2e: `checkout.spec.ts` (new, 15 tests), `helpers.ts` (`createProduct` moved here from `browse.spec.ts`, returns the id, takes the stock), `browse.spec.ts` (the 44px check covers `/checkout`, and a radio's target is its `label.pick`), `cart.spec.ts` (the API-recreating test now warms the storefront before it ends).

## `lib/orders.ts`
- `getOrder(number, token?)`: the guest detail with a token, `/store/me/orders/{number}` without one (SF4 adds the session); `null` on 404, throws `ApiError` otherwise. `Order` is typed by hand (the OpenAPI document gives the order routes no response schema).
- `cancelOrder(number, token?)`: null, or one sentence: `invalid_transition` "This order is already being prepared. Write to … to cancel it", `money_held` "A payment is recorded on this order. Write to … to cancel it and get a refund", `concurrency` "This order changed while you were cancelling it. Reload the page and try again"; anything else through `failureView`.
- `passFile(apiPath)`: streams the API's body with its `content-type`, `content-disposition` and `content-length`, `Cache-Control: private, no-store` (the QR changes as the balance does). A non-2xx keeps its status without a body (404 stays 404); a thrown fetch is 502.
- `orderPath(number, token?, suffix)`, `PAYMENT_METHODS`/`paymentName`, `shortDate` ("30 Nov 2026", in India's time zone; fixed month names, since ICU writes "Sept" for en-GB).

## `placeOrder` (the checkout form's action)
- `intent=state` (Update, `formNoValidate` so a half-filled form can re-price): `setState`, the form back as typed.
- 201: `dropCart()`, redirect to `/orders/{number}?token={accessToken}&placed=1`.
- 400: `address.pincode` → the `pincode` field, and so on; keys with no field here (`lines`) go in one sentence above the button. Every typed value comes back (`defaultValue` from the state; with JavaScript the form isn't reset at all, see `ActionForm`).
- 409 `out_of_stock`, `unavailable`, `discount_invalid`: redirect to `/cart?checkout={code}` (the cart stays and shows its line errors). 409 `cart_closed`, or no cookie: drop it, `/cart?checkout=cart_closed`. 404: drop it, `/cart?reset=1`. 409 `concurrency`: the form again, re-priced, with "Your cart changed while you were checking out…". A network failure, 429 or 5xx: the sentence from `failureView`, values kept.

## Test counts
- Unit: 9 (unchanged; `pnpm --dir storefront test:unit`).
- UI: 80 runs pass, 10 skipped by project (`pnpm --dir storefront test:e2e`; 51 + 9 before): 18 tests in `browse.spec.ts`, 12 in `cart.spec.ts`, 15 in `checkout.spec.ts`. `checkout_works_with_javascript_off` runs on the phone only.
- API: unchanged (no backend change). Admin: unchanged and not run (no admin change).

## Deviations from the plan (and why)
- **"We sent the details to …" is shown** after Place order, as the mock-up draws it. The interrupted run's test asserted it absent (written before M8.7); M8.7 now sends the confirmation on every checkout.
- **`checkout_twice_one_order_and_a_plain_message` uses two more tabs** instead of Back then Place order: with JavaScript, Back from the order page re-requests `/checkout` (dropping the cookie clears the router cache), and with no cart that redirects to the empty cart, so there is no form to press. The test checks that, then presses Place order on two forms still on screen: one with no cookie and one with the old cookie restored (the second press of a double click). Both land on `/cart` with "This cart was already checked out"; the Owner's order list has one order.
- **No cookie counts as `cart_closed`** in `placeOrder`: the only way to post the form without one is a page kept from before the order (another tab, Back with bfcache).
- **`placeOrder(state, formData)`**, not `placeOrder(formData)`: it is a `useActionState` action, and it also serves Update (`intent=state`), so the one form keeps one state.
- **`OrderView` takes `guest?: { token }`** (the token for the file links and Cancel, and the bookmark note) and `placed?`; it loads the state names itself.
- **The order page's progress animates only after a client navigation** (after Place order), not on a direct load from an email, the same rule as SF1a's PageEnter and HeroMoment: nothing starts hidden in the server HTML.
- **A blank "Choose a state" option** when the cart has no state (the mock-up defaults to the store's state); the select is `required`.
- **No "Sign in to use a saved address" line** under Email yet: `/login` arrives in SF4, which adds it with the saved-address picker.
- **`cart.spec.ts` changed:** its API-recreating test ran last on desktop; `checkout.spec.ts` now runs after it, and the storefront's first call to the recreated API failed ("We can't reach the shop"). The test now adds to the cart through the storefront until that works before it ends.

## Known gaps
- The checkout's state change needs **Update** (with JavaScript too), as the cart's "Delivering to" does. Place order uses the address's state either way; the order page shows the real GST.
- "We sent the details to …" is shown even if the store has turned the confirmation email off in the admin.
- No unit test for `lib/orders.ts` (spec §7.8 keeps unit tests to the variant resolver and the money formatter); the e2e suite covers it.
- The touch-target check covers `/checkout`, not the order page (it needs an order); the walkthrough checked the order page at 390 and 1440.

## Notes for the next module (SF4)
- Customer checkout: `placeOrder` posts the guest cart (`checkoutCart`); for a session, post `/store/me/cart/checkout` (with `addressId` for a saved address) and redirect to `/account/orders/{number}?placed=1`, without `dropCart()`.
- `/account/orders/[number]`: `getOrder(number)` (no token) calls `/store/me/orders/{number}` once `api()` sends the Bearer token; render `<OrderView order basePath={`/account/orders/${n}`} placed />` (no `guest`). `cancelOrderAction` already redirects to `/account/orders/{n}` when the form has no token. Add the two file routes under `/account/orders/[number]/` with `passFile(orderPath(number, undefined, "/invoice.pdf"))`.
- `CheckoutForm` is guest-only; SF4 adds the saved-address picker (`addressId`) and the "Sign in to use a saved address" link.
