# SF4: storefront accounts

Plan task SF4 "Accounts" (`docs/superpowers/plans/2026-11-29-storefront.md`), spec §7.1 (login, register, account routes), §7.4 (session, sign-in, refresh, sign-out) and §8 item 2. No backend change. Before it, commit `fix(sf3): review minors` closed SF3 review Minors 1 to 9 (see "SF3 review fixes" below).

## Try it yourself
1. Bring up the branch's stack and the storefront as in SF1a ("Try it yourself" steps 1 and 2). Mailpit (http://localhost:8025) shows the Welcome and order emails.
2. **Register:** header **Sign in**, then "Create an account". The password field says "At least 6 characters, with a capital letter, a number and a symbol". A weak password ("weak") comes back with Identity's rules under the field ("Passwords must be at least 6 characters. Passwords must have at least one…"), the email kept and the password empty. A good one signs you in straight away and lands on `/account` ("Your account", your email, Orders and Addresses tabs, Sign out). The header now reads **Account**. The Welcome email's confirm link goes to `/account/confirm` (SF5).
3. **Addresses:** Addresses, then **Add an address**: Label (Home, Office), Full name, Mobile number, street, area, City, PIN code, State, **Save address**. The first is "(default)". Add a second, then **Make default**, **Edit** (a bad PIN code shows "Pincode must be 6 digits, not starting with 0" under the field, everything kept) and **Delete** (another becomes the default).
4. **Merge:** Sign out (back to `/`, header Sign in, Cart 0). As a guest add something to the cart, then Sign in: the guest lines are added to what your account's cart already had, and the `sf_cart` cookie is gone.
5. **Checkout:** `/checkout` shows your email (no box), your saved addresses as cards with the default chosen, **Update** (re-prices the summary for the chosen address's state) and "Add a new address" (`/account/addresses/new?next=/checkout`, which comes back to the checkout). With no saved address it is the guest's address form. **Place order** lands on `/account/orders/{n}`: "Order placed. We sent the details to …", no bookmark note, the UPI code from `/account/orders/{n}/upi-qr.svg`, Cancel. `placed=1` leaves the address bar.
6. **Orders:** `/account` lists the orders newest first ("Order 1042, ₹…, 30 Nov 2026, 1 item, Pending, unpaid"), with All, Pending, Confirmed, Shipped, Delivered, Cancelled above (links, `?status=`). "Newer orders" and "Older orders" page through more than 20. A guest order placed with the same email isn't listed. Another customer's order number is the not-found page.
7. **Next:** `/account/addresses` signed out goes to `/login?next=%2Faccount%2Faddresses` and back there after signing in. `/login?next=https://evil.example` (or `//…`, `/\…`) lands on `/account`.
8. **Staff:** owner@demo.local on `/login` says "This account can't shop here" and stays signed out.
9. **Wrong password:** "That email and password don't match", the email kept. Five wrong tries lock the account for a few minutes ("Too many tries…", Identity's lockout).
10. With JavaScript off all of it works through full-page posts.

Screens (`docs/screens/sf4/`), the walkthrough (register with a weak password then a good one, add an address, sign out, add to the cart as a guest, sign in from `/login?next=/cart` so the cart merges, check out with the saved address by UPI, the account order page, the orders list and its Cancelled filter): `register-weak-password`, `account-empty`, `address-new`, `addresses`, `login`, `cart-after-sign-in`, `checkout-saved-address`, `account-order-placed`, `account-orders`, `account-orders-cancelled`, each at `-390` and `-1440` from Obscura (fallback font), and the same names with `-chromium` from Chromium with Anek Latin. Every step, forms included, worked in Obscura; no page errors in either. Taken against the e2e stack (:28080) and its build on :3100.

## Endpoints added
None (no backend change). Uses `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/manage/info`, `/store/me/cart` (all operations, `merge`, `checkout`), `/store/me/orders` (`?status=&page=`), `/store/me/orders/{number}` (and `/cancel`, `/invoice.pdf`, `/upi-qr.svg`), `/store/me/addresses` (GET, POST, PUT/DELETE `/{id}`, POST `/{id}/default`).

## Storefront routes added
- `/login?next=`, `/register?next=` (`src/app/{login,register}/{page.tsx,actions.ts}`). Signed in already, both go straight to `next`. `signOutAction` is in `login/actions.ts`.
- `/account?status=&page=` (orders), `/account/orders/[number]` (+ `invoice.pdf`, `upi-qr.svg` Route Handlers), `/account/addresses`, `/account/addresses/new?next=`, `/account/addresses/[id]` (actions in `account/addresses/actions.ts`).
- `src/proxy.ts`: runs on every page, Server Action and Route Handler (not `_next/static`, `_next/image`, `favicon.ico`).

## Files
- New: `src/lib/session.ts` (+ `session.test.ts`), `src/lib/account.ts`, `src/proxy.ts`, the routes above, components `auth-form` (client), `account-head`, `address-fields`, `address-form` (client).
- Changed: `src/lib/api.ts` (Bearer), `src/lib/cart.ts` (customer cart, `mergeGuestCart`, `SIGNED_OUT`), `src/lib/orders.ts` (`getOrders`, `ORDER_STATUSES`), `src/app/checkout/{page.tsx,actions.ts}`, `src/components/checkout-form.tsx` (saved-address picker, "Sign in to use a saved address"), `header.tsx` (Account), `layout.tsx`, `globals.css` (`.narrow`, `.tabs`, `.olist`, `.addr`, current chip).
- e2e: `account.spec.ts` (new, 20 tests: the brief's 17, plus `session_the_api_refuses_before_it_expires_ends_on_the_login_form`, `refused_access_token_with_a_live_refresh_token_is_renewed` and `garbage_cart_cookie_is_dropped_at_sign_in` from fix round 1). `browse.spec.ts`: `listing_unknown_filter_key_is_ignored_not_an_error` compares counts again until the catalog cache's stale-while-revalidate entries are fresh (the longer suite made it read one stale entry).

## `lib/session.ts`
- Cookie `sf_session`: JSON `{ accessToken, refreshToken, expiresAt }` (epoch ms), httpOnly, `SameSite=Lax`, `Secure` in production, 14 days, path `/`. `getSession()`, `setSession()`, `clearSession()`, `parseSession()` (anything that isn't that shape is no session).
- `refreshSession(refreshToken, ip)`: `/auth/refresh`; the new session, `null` when the API refuses (dead), `undefined` when it can't be reached, 5xx or 429.
- `safeNext(next)`: `next` only when it starts with one `/` (not `//` or `/\`) and has no control characters or backslashes; otherwise `/account`. Unit-tested.
- Imports nothing else from `lib`, so `proxy.ts` uses it.

## `proxy.ts`
- Within 60 seconds of `expiresAt`: refresh. The new cookie is set on the response and on the request, so the page rendered by the same request already uses the new token. A refused refresh clears the cookie; an unreachable API leaves it.
- On `/login` and `/register` any session is refreshed, whatever its expiry. An account page or the checkout whose API call got a 401 (a token refused before `expiresAt`: keys rotated, user blocked, tampered) sends the shopper to `/login?next=…`, and `/login` sends a signed-in shopper straight back, so without this the two redirect to each other forever. Now a refused refresh clears the cookie and the sign-in form shows; a refresh that works (only the access token was bad) sends them back with a new token.
- A cookie that isn't a session is deleted.
- `/account` and `/account/*` without a session: redirect to `/login?next=<path and query>`, except `/account/confirm`, `/account/reset`, `/account/forgot` (SF5).

## `lib/api.ts`, `lib/cart.ts`, `lib/account.ts`
- `api(ip?, bearer?)`: in request scope (no `ip` passed) it adds `Authorization: Bearer` from `sf_session`; `bearer` overrides it (sign-in uses the token it has just been given). The cached catalog getters pass `ip`, so they never read the cookie and never send a token.
- `cart.ts`: every call goes to `/store/me/cart` when signed in, else the guest cart (`getCart`, `cartCount`, `addToCart`, `setQty`, `setDiscount`, `setState`, `checkoutCart`). A 401 or 403 on read is "no cart"; a 401 on a change is `SIGNED_OUT`. `mergeGuestCart(bearer)`: `POST /store/me/cart/merge` with the cookie's `{cartId, token}`, errors swallowed, then `sf_cart` dropped.
- `account.ts`: `signIn(email, password)` (login, then `GET /store/me/cart` with the new token: 403 means staff and nothing is stored; else set the session, merge, drop `sf_cart`), `getEmail()` (`/auth/manage/info`), `getAddresses`, `saveAddress`, `deleteAddress`, `makeDefaultAddress`, `addressLines`.

## Checkout for a customer (`placeOrder`)
- Body: `email` (the account's, a hidden input), and `addressId` when a saved address is picked, else `address`.
- Update with a saved address puts that address's state on the cart.
- 201: `refresh()` and `/account/orders/{n}?placed=1`; the cart cookie isn't touched (the customer's next cart is new on the server).
- 401: `/login?next=%2Fcheckout`. 404 for a customer: "That saved address is gone. Pick another one". The rest as for a guest (SF3).

## SF3 review fixes (commit `fix(sf3): review minors`)
- Enter or Go in the checkout form places the order: a clipped, 44px, out-of-tab-order copy of Place order is the form's first submit button (`.default-submit`). Works without JavaScript.
- `orderPath()` returns null for a number that isn't all digits; `getOrder` gives null (404), `cancelOrder` the not-found sentence, `passFile(null)` a 404. Checked with curl: Next itself normalizes `%2E` and `%2E%2E` segments (308 to `/orders`, or resolved upward) before routing, so dot segments never reached this code; the check still guards the customer path.
- A UPI order with a balance but no `upiLink` (and any future method) reads "Pay ₹… by {method}. Write to {email} for the payment details", never "on delivery".
- `placed=1`: `DropParam` takes it out of the address bar after the first render (JavaScript), and the bookmark note links "this page" to the URL without it.
- Cancel is its own client component (`cancel-order.tsx`); a refused cancel re-opens the `<details>`, so the message is seen without JavaScript.
- `recreateApiWithFreeShippingOver` is async and polls `/health` from the host after `docker compose up --wait`; the storefront warm-up retry in `cart.spec.ts` is gone and the following specs pass, so it was Docker's port forwarding, not pooled sockets.
- Trivial: `.panel summary` padding 12px, the unused `slug`, the bank caption's full stop.

## Test counts
- Unit: 10 (`pnpm --dir storefront test:unit`), 9 before. New: `safeNext_rejects_absolute_and_protocol_relative_urls`.
- UI: 122 runs pass, 12 skipped by project (`pnpm --dir storefront test:e2e`; 80 + 10 before): 20 tests in `account.spec.ts` (`accounts_work_with_javascript_off` on the phone only), 18 in `browse.spec.ts`, 12 in `cart.spec.ts`, 17 in `checkout.spec.ts` (`enter_in_the_checkout_form_places_the_order` and `refused_cancel_is_shown_without_javascript`, phone only, are new).
- API: unchanged (no backend change). Admin: unchanged and not run (no admin change).

## Deviations from the plan (and why)
- **`signIn` lives in `lib/account.ts`**, with the address calls and `getEmail`, not in `session.ts`: `proxy.ts` imports `session.ts`, which then imports nothing else from `lib` (no API client or cart code in the proxy).
- **No `actions.ts` under `/account/orders/[number]`:** the guest page's `cancelOrderAction` already cancels the customer's order when the form has no token, and redirects to `/account/orders/{n}`.
- **A refresh that can't reach the API keeps the session** (network, 5xx, 429), against spec §7.4's "clears the session if the refresh fails" (coordinator's ruling); only a refusal (401, 400) clears it. Clearing on an outage would sign every customer out for it.
- **A staff account is never stored**, rather than stored and signed out again: `signIn` checks `/store/me/cart` with the new token before setting the cookie. Same result, nothing to undo.
- **`safeNext` is stricter than the brief:** it also refuses control characters (`/\t/evil.example` becomes `//evil.example` in a browser) and any backslash.
- **The account's email comes from `/auth/manage/info`** (one call per account page and checkout), since the cookie's shape is fixed to the three token fields.
- **Saved addresses at checkout are cards plus "Add a new address"** (to the address form, `next=/checkout`), as the mock-up draws, not a "new address" option with fields inline. With no saved address the typed form is shown and sent as `address`; it isn't added to the address book.
- **The status filter is a row of links** (All and the five statuses, `?status=`); the mock-up draws the list without one.
- **Password errors are Identity's own sentences**, full stops removed and joined. A taken email says "There is already an account with this email. Sign in instead".
- **`shopper_ip_is_forwarded` (browse.spec) changed:** it relied on making the build's first catalog calls, and `account.spec.ts` now sorts before it. It also adds to the cart and opens `/cart`, whose calls are never cached, so it holds whatever runs first; the ordering note in `playwright.config.ts` went with it.

## Known gaps
- An access token the API refuses before its `expiresAt` (keys rotated, the user blocked) is only checked once the shopper reaches `/login` (an account page or the checkout sends them there on a 401, and the refresh there signs them out or renews the token). Until then, on other pages, the header still says Account and the cart reads as empty; a cart change says "Your session has ended. Sign in again to change your cart".
- A garbage `sf_cart` is dropped at sign-in (and, as in SF2, replaced on the next add).
- The merge drops guest lines past the API's 100-line limit without saying so.
- Lockout ("Too many tries…") and the orders list's paging (over 20 orders) have no e2e test.
- `/account/confirm`, `/account/reset`, `/account/forgot` are 404 until SF5 (they pass the proxy).
## Notes for the next module (SF5)
- `/account/confirm`, `/account/reset` and `/account/forgot` already pass the proxy without a session; `/login` links "Forgot your password?" to `/account/forgot`.
- `signIn()` in `lib/account.ts` is what a "Sign in" after a reset should call; `safeNext()` for any `next`.
- `AuthForm` (email + password, `newPassword` for the rules line) fits the reset page's new password only partly (no email field there); `Field` and `Notice` do the rest.
