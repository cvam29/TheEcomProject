# SF5: storefront email pages, help pages and fork notes

Plan task SF5 "Email pages, help pages and hand-over to forks" (`docs/superpowers/plans/2026-11-29-storefront.md`), spec §7.1 (confirm, forgot, reset, help, not found, error), §7.7 and §9 slice 5. No backend change. This is the last storefront slice: the shop now builds for production with no warnings, and `storefront/BRANDING.md` is what a fork reads.

## Try it yourself
1. Bring up the branch's stack and the storefront as in SF1a ("Try it yourself" steps 1 and 2). Every email lands in Mailpit (http://localhost:8025); the dev compose already points the links at the storefront on :3000.
2. **Confirm:** register on `/register` (you're signed in straight away, as before). Mailpit's "Welcome to Demo Store" → **Confirm your email** opens `/account/confirm?userId=…&code=…`: "Email confirmed, Your account is ready" with **Go to your account** (or **Sign in** when opened signed out). The same link opened again still says confirmed.
3. **Bad confirm link:** `/account/confirm?userId=00000000-0000-0000-0000-000000000000&code=bad` (or no parameters): "That link didn't work. The link may be old or already used…" with an Email box and **Send a new link** → "Check your email". Mailpit gets "Confirm your email".
4. **Forgot:** sign out, `/login` → "Forgot your password?" → `/account/forgot`. Enter the confirmed address → **Email me a reset link** → "Check your email. If that address has an account, a reset link is on its way". An unknown or unconfirmed address shows the same page and nothing is sent (the API only mails confirmed addresses). Below it, for every address: "No email? If you never confirmed your address, we can't send a reset link yet…" with **Send a confirmation link** → "Check your email"; confirm from that email, ask again, and the reset link arrives.
5. **Reset:** Mailpit's "Reset your Demo Store password" → **Choose a new password** opens `/account/reset?email=…&code=…` ("Choose a new password, For you@…"). "weak" comes back with Identity's rules under the field and the box empty. A good password signs you in and lands on `/account` (if that sign-in fails, e.g. the account is locked out, `/login?reset=1` says "Your password is changed. Sign in with it"). The old password no longer works, and the same link again says "This link has expired or was already used" with **Get a new link** (`/account/forgot`). A link with its code cut off says "That link didn't work" straight away.
6. **Order email:** place a guest order; Mailpit's "Your Demo Store order #… is confirmed" → **View your order** opens `/orders/{n}?token=…` (without the "Order placed" line, which is only for the moment of placing).
7. **Help:** the footer's Help links: `/help/delivery-and-returns`, `/help/contact`, `/help/privacy`, `/help/terms`, from `storefront/src/content/help/*.md`. `/help/anything-else` is the not-found page (404).
8. With JavaScript off all of it works through full-page posts.

Screens (`docs/screens/sf5/`), the whole shop walked in Obscura at `-390` and `-1440`: `home`, `listing`, `product`, `cart`, `checkout`, `order-placed`, `order-from-email` (the order email's link opened in a fresh browser), `confirm` (from the Welcome email), `forgot`, `forgot-sent`, `reset-weak-password`, `account-after-reset`, `account` (signed in again with the new password), `reset-bad-code`, `confirm-bad-code`, `help-delivery-and-returns`, `help-contact`, `help-privacy`, `help-terms`, `help-not-found`. The new pages also as `-chromium` (Chromium with Anek Latin; Obscura draws with a fallback font and no underlines). Every step worked in Obscura; no page errors in either. Taken against the e2e stack (:28080, Mailpit :38025) and its build on :3100.

## Endpoints added
None (no backend change). Uses `GET /auth/confirmEmail`, `POST /auth/resendConfirmationEmail`, `POST /auth/forgotPassword`, `POST /auth/resetPassword`.

## Storefront routes added
- `/account/confirm?userId=&code=[&changedEmail=]` (`?sent=1` after a new link is asked for); action `resendAction`.
- `/account/forgot` (`?sent=1` once asked, with the confirm-link offer posting to `resendAction`); action `forgotAction`.
- `/account/reset?email=&code=`; action `resetAction` (reset, then `signIn()`, then `/account`).
- `/help/[page]`: the slugs in `store.help`, read from `src/content/help/<slug>.md`.
- All three `/account/*` pages already passed `proxy.ts` without a session (SF4).

## Files
- New: `src/app/account/{confirm,forgot,reset}/{page.tsx,actions.ts}`, `src/app/help/[page]/page.tsx`, `src/content/help/{delivery-and-returns,contact,privacy,terms}.md`, `src/components/email-form.tsx` and `reset-form.tsx` (client, `useActionState` + `ActionForm`), `src/lib/markdown.ts` (+ `markdown.test.ts`), `storefront/BRANDING.md`, `e2e/email-pages.spec.ts`.
- Changed: `src/lib/account.ts` (`confirmEmail`, `askForEmail`, `resetPassword`), `src/content/store.ts` (comments), `src/app/globals.css` (link underline, `.prose` headings, lists and inline links), `next.config.ts` (`outputFileTracingIncludes` for the help Markdown), `e2e/helpers.ts` (`MAILPIT` :38025, `mailTo`, `waitForMail`, `linkIn`), `e2e/compose.ports.yml` (the three link URLs → :3100), `docs/STOREFRONT.md` (opening; "Email links" under sign-in), `README.md`.

## `lib/account.ts` additions
- `confirmEmail(userId, code, changedEmail?)`: true when confirmed, false when the API refuses (401/400), throws otherwise (the page shows the failure view with a retry link). A `userId` that isn't a GUID is refused without calling the API, which answers it with a 500.
- `askForEmail(route, email)`: forgotPassword or resendConfirmationEmail. Both answer 200 for any address, so the pages never say whether one has an account.
- `resetPassword(email, code, newPassword)`: null when set, `"expired"` for a refused code (400 `InvalidToken`, which also covers an unknown email), `{password}` for Identity's rules, else a sentence. A reset changes the security stamp, so the account's other sessions die at their next refresh (checked: the old refresh token gets 401).

## Help pages and Markdown
`lib/markdown.ts` renders a small subset on the server: `##`/`###` headings (`#` becomes `##`, since the page title from `store.help` is the h1), paragraphs, `- ` lists, `**bold**`, and links to `/path`, `http(s)://`, `mailto:` and `tel:` (others show as text). Everything is HTML-escaped. No new dependency. The files are read at request time (the root layout reads cookies, so every page is dynamic); `outputFileTracingIncludes: {"/help/*": ["src/content/help/*.md"]}` ships them with the server build (checked in the route's `.nft.json`).

## Test counts
- Unit: 12 (`pnpm --dir storefront test:unit`), 10 before. New: `markdown_renders_headings_paragraphs_lists_bold_and_links`, `markdown_escapes_html_and_drops_unsafe_links`.
- UI: 145 runs pass, 13 skipped by project (`pnpm --dir storefront test:e2e`; 122 + 12 before SF5). `email-pages.spec.ts`, 12 tests: the brief's 9 (`email_pages_work_with_javascript_off` on the phone only), `reset_with_a_weak_password_shows_the_rule`, and from fix round 1 `forgot_password_for_an_unconfirmed_address_offers_a_confirm_link_first` and `reset_that_cannot_sign_in_says_the_password_changed`.
- API: unchanged (no backend change). Admin: 104 pass (`pnpm --dir admin test:e2e`, project ecom-e2e), the first run since SF0 changed the demo preset; nothing needed fixing.
- `pnpm --dir storefront build`: no warnings.

## Deviations from the plan (and why)
- **Mailpit is :38025 and the link URLs live in `storefront/e2e/compose.ports.yml`**, not `docker-compose.e2e.yml` (coordinator's ruling): the storefront suite has its own compose project, and the shared file's :3000 links are what `admin/e2e/emails.spec.ts` asserts. `docker-compose.e2e.yml` is unchanged.
- **Register is unchanged**: it still signs in straight away. The API doesn't require a confirmed address to log in (M8.7), so the "Check your email" ending the brief allowed for doesn't apply.
- **The order page's "We sent the details to {email}" line stays**, on first landing only, as SF3 built it. Neither the order response nor `/store/settings` says whether the confirmation email is switched on, so the storefront can't hide it when a store turns that email off in the admin (Known gaps).
- **A reset signs the customer in** and opens `/account`, rather than ending on the sign-in form as the mock-up draws: they have just typed the password, and `signIn()` (SF4) does the cart merge too.
- **The bad-confirm page offers "Send a new link"** (resendConfirmationEmail), which the mock-up doesn't draw; without it an old Welcome link is a dead end.
- **Links are underlined again** (`globals.css`, `a { text-decoration: underline }`): Tailwind's preflight had taken the browser's underline off every link since SF1, so "Forgot your password?", "Create an account", "Back to sign in" and the help pages' inline links looked like plain text. The mock-up keeps the browser's underline; the rules lifted from it already remove it on cards, tabs, nav, chips, the footer and buttons. Checked in Chromium on home, listing, product, cart, checkout, sign-in, register and the new pages: the links that gained one are text links (category tree, "See all", breadcrumb, cart line name, "Edit cart"), as in the mock-up.
- **An extra test**, `reset_with_a_weak_password_shows_the_rule`, beyond the brief's list.
- **No stop for the user** after the walkthrough (coordinator's ruling: the slices run straight through).

## Known gaps
- **Forgot password needs a confirmed address** (the API's rule) while registering doesn't ask for one, so a customer who ignored the Welcome email gets no reset link. The storefront works around it: the "Check your email" page offers a confirmation link to every address, then the reset works. The backend alternative is to send reset links to unconfirmed addresses too (or to send the confirm email when an unconfirmed address asks for a reset), a foundation change for the user to decide.
- The "We sent the details" line shows even when a store has switched the order confirmation email off. Fix: an API field (e.g. `emailsOn` on `/store/settings` or the order) and one condition in `order-view.tsx`.
- `GET /auth/confirmEmail` answers a non-GUID `userId` with 500 (foundation, Identity's `FindByIdAsync`). The storefront guards it; another client would see a 500.
- No staff `/reset-password` page in the admin yet (foundation gap, M8.7): staff reset links still 404.
- `SITE_URL` is in `.env.local.example` and the plan, but nothing reads it yet (sitemap and canonical links come at launch, spec §3).
- `brand/index.ts` has no logo option (the plan's file list mentions an optional logo; SF1a built the text wordmark only). BRANDING.md says so.
- The help pages are demo text and the contact page repeats the support email from `store.legal` by hand.

## Touch targets
Links inside a sentence are exempt from the 44px minimum (`.prose a, a.inline` in `globals.css`): the help pages' inline links and the order page's "Bookmark this page" link. WCAG 2.5.8 exempts links in running text, and a 44px inline-flex link breaks the line height (it left a tall gap after "this page"). Every other link and control keeps 44px, as the plan's global constraint says.

## Fix round 1 (review)
- I-1: the forgot "Check your email" page offers a confirmation link (above). Test `forgot_password_for_an_unconfirmed_address_offers_a_confirm_link_first`; `forgot_password_for_an_unknown_address_says_the_same_thing` checks the offer shows for an unknown address too.
- A reset whose sign-in then fails lands on `/login?reset=1` with "Your password is changed. Sign in with it". Test `reset_that_cannot_sign_in_says_the_password_changed` (locked out by five wrong passwords).
- The "Bookmark this page" link is `a.inline` (no 44px line gap).
- `confirm_with_a_bad_code_explains` also opens `?userId=abc&code=x`: 200 and "That link didn't work", no 500.

## Notes for the next module
- A fork reads `storefront/BRANDING.md`: two places to edit, a kitchenware worked example, and the going-live list (env vars, the API's three link URLs, image hosts).
- Deploying (Vercel) waits for the foundation's M9 `FORKING.md`.
- The final review should look at SF3 Minors 10 and 11 (deferred) and the SF4 Minors in `task-SF4-review.md`.

## Final review fixes
- **Failures leave a trace:** `failureView` logs one `console.error` line with the status only (unreachable, 5xx, 401, 403); never a URL, query, token or header. The failure page keeps status 200: Next 16 gives a page no way to set a status other than `notFound()` and friends, so it was left as is.
- **`API_URL`:** `apiBase()` in `lib/session.ts` strips trailing slashes; the shared client and `refreshSession` both use it.
- **A guest cart's 401 or 403** is now a failure view, not an empty cart (a signed-in customer's still reads as none).
- **The edit-address page** redirects a 401 to `/login?next=`; **a help entry without its `.md` file** is the not-found page.
- **`proxy.ts`** redirects non-GET and non-HEAD requests with 303, so a Server Action POST is not replayed to `/login`.
- **Path params:** `isSlug` (catalog.ts) guards the product slug, `isVariantId` (cart.ts) the cart variant id; the account `page` is clamped to 1..1000.
- **Security headers** (`next.config.ts`, every route): `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy: same-origin`, `nosniff`. Nothing in the storefront frames the UPI QR SVG or the invoice PDF; they load as image and navigation.
- **`dangerouslyAllowLocalIP`** is on only outside production, or with `ALLOW_LOCAL_IMAGE_HOSTS=1` (the e2e run sets it, since it uses `next start`). Documented in BRANDING.md.
- **`x-forwarded-for`:** the first entry is correct on Vercel, which overwrites the header; a self-hosted fork must sit behind a proxy that overwrites `x-forwarded-for` (also in BRANDING.md).
- **Left alone:** the unbounded catalog cache (a `ponytail:` comment in `lib/catalog.ts` names the ceiling), and `SITE_URL`.
