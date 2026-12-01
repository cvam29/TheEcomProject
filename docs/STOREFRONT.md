# Building a storefront on the store API

This is the contract between the store API and a storefront (spec §7.4 and §7.8). The template ships one built on it: `storefront/`, a Next.js 16 app (run it as in the README; a fork restyles and refills it through `storefront/BRANDING.md`, and its own design is `docs/superpowers/specs/2026-11-29-storefront-design.md`). A store that writes its own storefront follows this document instead. Every example below is a real request and response from the dev API (`docker compose up -d --build`, http://localhost:8080, key `dev-key`) or from the API tests. Long ids are shortened with `…`.

Contents: [Calling the API](#calling-the-api) · [Catalog](#catalog) · [Cart](#cart) · [Sign-in and merging the cart](#sign-in-and-merging-the-cart) · [Checkout](#checkout) · [Order page](#order-page) · [Customer account](#customer-account) · [Errors](#errors)

## Calling the API

- **From the server only.** Call the API from Server Components, Server Actions and Route Handlers. The browser never sees the API URL or the key, so there is no CORS.
- **Headers on every call:**
  - `X-Api-Key: <Api__Key>`. Without it every route except `/health` is 401.
  - `X-Client-IP: <shopper's IP>`, taken from the first `x-forwarded-for` entry. The API trusts it only on keyed requests. The rate limiter buckets `/store/*` and `/auth/*` by it: 120 requests a minute per IP by default (`RateLimit__PermitLimit`). Over the limit is 429 with `Retry-After`. Without the header, every shopper shares your server's bucket.
  - `Authorization: Bearer <accessToken>` for a signed-in customer.
  - `X-Cart-Token: <token>` on guest cart routes.
- **Typed client:** generate types from `/openapi/v1.json` (served in Development). `openapi-typescript` + `openapi-fetch` is recommended.
- **JSON:** camelCase, enums as strings, money as a number with 2 decimals, prices include GST. One currency per store (`/store/settings`).
- **Store settings:** `GET /store/settings` gives `{"name":"Demo Store","currency":"INR","flatShipping":0,"freeShippingOver":0,"paymentMethods":["COD","BankTransfer","UPI","Online"],"gstin":"29ABCDE1234F1Z5"}` (the e2e stack; the dev compose sets `Store__FlatShipping` 79 and `Store__FreeShippingOver` 999).
- **States:** `GET /store/states` gives the GST state codes for address forms: `[{"code":"01","name":"Jammu and Kashmir"},{"code":"02","name":"Himachal Pradesh"},…]`. Every `stateCode` the API takes must be one of these.

## Catalog

Anonymous apart from the key. Only Active products and public attributes are returned. Catalog pages can use time-based revalidation (60s is fine).

| Route | Returns |
|---|---|
| `GET /store/categories` | the category tree: `[{id, name, slug, description, imageUrl, children:[…]}]` |
| `GET /store/collections` | active collections: `[{name, slug, description, imageUrl}]` |
| `GET /store/attributes?productType=` | filter definitions `[{key, label, kind, options}]`. Pass `productType` on a single-type listing. Without it you get all of them, merged by key. |
| `GET /store/products?category=&collection=&productType=&q=&minPrice=&maxPrice=&sort=&page=&pageSize=&attr[key]=value` | `{items:[{id, slug, name, image, priceFrom, compareAtPrice, availability, attributes, variantCount, options}], total, page, pageSize}`. `variantCount` is the product's number of variants. `options` are the options of the variant `priceFrom` comes from (the cheapest; on a tie the first in order; `{}` without variants), so a card can show that variant's colour. `sort` is `newest`, `price_asc`, `price_desc` or `name`. `pageSize` defaults to 20 (max 100). |
| `GET /store/products/{slug}` | the product with its variants (below) |

```json
GET /store/products/daily-multivitamin
{"id":"01a22688-…","slug":"daily-multivitamin","name":"Daily Multivitamin",
 "description":"<p>One tablet a day for <em>general health</em>.</p>","images":[],"productType":"Supplement",
 "category":{"name":"Vitamins","slug":"vitamins"},
 "attributes":[{"key":"brand","label":"Brand","value":"Demo Nutrition"},{"key":"goal","label":"Goal","value":"General health"},
               {"key":"diet","label":"Diet","value":"Veg"},{"key":"servings","label":"Servings","value":60},{"key":"expiry","label":"Expiry","value":"01/2028"}],
 "variants":[{"id":"01a22688-065a-7ff3-90fe-da40ebfaeeb5","name":"60 tablets","options":{"Pack":"60 tablets"},"price":599.00,
              "compareAtPrice":null,"availability":"InStock"}]}
```
```json
GET /store/products?collection=bestsellers&pageSize=2
{"items":[{"id":"01a22688-…","slug":"whey-protein-isolate","name":"Whey Protein Isolate","image":null,"priceFrom":3499.00,"compareAtPrice":3999.00,
           "availability":"InStock","attributes":{"diet":"Veg","goal":"Muscle gain","brand":"Demo Labs","expiry":"08/2028","servings":30},"variantCount":5,
           "options":{"Size":"1 kg","Flavour":"Chocolate"}},
          {"id":"01a22688-…","slug":"creatine-monohydrate","name":"Creatine Monohydrate","image":null,"priceFrom":849.00,"compareAtPrice":null,
           "availability":"InStock","attributes":{"diet":"Veg","goal":"Muscle gain","brand":"Demo Labs","expiry":"11/2028","servings":83},"variantCount":1,
           "options":{"Size":"250 g"}}],
 "total":4,"page":1,"pageSize":2}
```
- `description` is HTML the API has already sanitised. Render it as HTML.
- `availability` is `InStock`, `Low` or `OutOfStock`. Stock counts are never exposed.
- Carts and orders always refer to a **variant id**. A product with one option still has one variant.

## Cart

The cart lives on the server (spec §7.8). It stores variant ids and quantities only. **Every response reprices it** with the same code as checkout, so the cart always shows live prices, stock problems, the discount and (once a state is set) the GST split. Nothing is reserved while items sit in a cart. Stock is taken at checkout.

### Guest cart

```
POST /store/carts                       → 201, Location: /store/carts/{id}
```
```json
{"token":"pW1lmTEXfhlFEe5CIZSkMLgrcJ4r-ZiaH0AXfsA6aR8","id":"01a2264f-17b0-7b5a-908d-127ca4e8c506","status":"Active",
 "lines":[],"discountCode":null,"discountError":null,"stateCode":null,
 "subtotal":0,"discountTotal":0,"shippingTotal":0,"total":0,"tax":null,"errors":[]}
```
- Keep `{id, token}` in an **httpOnly cookie**. The token is returned only here. The API stores only its SHA-256 hash, so a lost token means a new cart.
- Send `X-Cart-Token: <token>` on every call to `/store/carts/{id}/…`. A wrong id, a wrong token and a customer's cart all give the same 404. If you get a 404, drop the cookie and create a new cart.
- Create the cart lazily, when the shopper first adds something.
- **Send one change at a time per cart.** Every change writes the cart under a version check, so two changes in flight at once (a double click, two tabs) can make the second a 409 `concurrency`. Queue cart changes per cart, and on 409 `concurrency` reload the cart and retry.

### Customer cart

`/store/me/cart` (Bearer token, customers only, staff get 403) is the signed-in shopper's one Active cart. It is created on first use, so just `GET` it. After a checkout the next `GET` returns a new, empty cart.

### Operations

These are the same under `/store/carts/{id}` (with `X-Cart-Token`) and `/store/me/cart` (with the Bearer token). Each returns the cart view.

| Call | Body | Notes |
|---|---|---|
| `GET` | | |
| `PUT …/lines/{variantId}` | `{"qty":2}` | **Sets** the quantity (it does not add). `0` removes the line, and removing an absent line is fine. Qty is 0 to 10,000. A cart holds at most 100 lines. An unknown variant is 400 (`errors.variantId`). |
| `DELETE …/lines` | | empties the cart |
| `PUT …/discount` | `{"code":"WELCOME10"}` | Stored even when it isn't valid. The view reports why in `discountError`. Codes are case-insensitive. |
| `DELETE …/discount` | | |
| `PUT …/state` | `{"stateCode":"27"}` | Adds the GST preview (`tax`). An unknown code is 400. The delivery address decides the real place of supply at checkout. |
| `DELETE …/state` | | |
| `POST …/checkout` | see [Checkout](#checkout) | |

```json
PUT /store/carts/01a22688-…/lines/01a22688-065a-7ff3-90fe-da40ebfaeeb5   {"qty":2}
{"id":"01a22688-568e-7d97-ba37-4da7774a0cc2","status":"Active",
 "lines":[{"variantId":"01a22688-065a-7ff3-90fe-da40ebfaeeb5","qty":2,"productName":"Daily Multivitamin","variantName":"60 tablets",
           "productSlug":"daily-multivitamin","image":null,"unitPrice":599.00,"lineTotal":1198.00,"availability":"InStock","error":null,"options":{"Pack":"60 tablets"}}],
 "discountCode":null,"discountError":null,"stateCode":null,
 "subtotal":1198.00,"discountTotal":0,"shippingTotal":0,"total":1198.00,"tax":null,"errors":[]}
```
```json
PUT …/state {"stateCode":"27"}     →  "stateCode":"27", "tax":{"taxableTotal":1015.25,"cgstTotal":0,"sgstTotal":0,"igstTotal":182.75}
PUT …/discount {"code":"WELCOME10"} →  "discountCode":"WELCOME10", "discountError":"not_found", "discountTotal":0
```

**Reading the view:**
- `lines` lists every line in the order it was added, with live names, the slug (link to `/products/{slug}`), the first image, the price and the variant's `options` (`{}` on a `not_found` line).
- A line that can't be sold carries `error`, and the same `{variantId, code}` is in `errors[]`. The codes are `not_found`, `inactive` (the product was unpublished), `out_of_stock` and `insufficient_stock` (fewer left than the qty). **Error lines stay in the cart but are left out of the totals.** Show the message next to the line and let the shopper lower the qty or remove it. Checkout refuses a cart with error lines (409).
- `discountError` is `not_found`, `inactive`, `not_started`, `expired`, `used_up` or `min_subtotal`. With an error, `discountTotal` is 0.
- Shipping is free when `subtotal − discountTotal ≥ freeShippingOver` (0 turns free shipping off), otherwise it is `flatShipping`. An empty cart ships free.
- `tax` is `null` until a state is set. Intra-state (the store's own state) splits into CGST and SGST, otherwise it is IGST. A store without a GSTIN shows zeros.
- `status` is `Active`, `Converted` (checked out) or `Merged` (merged into a customer's cart). A closed cart can still be read, but every change and a second checkout are 409 `cart_closed`. Drop the cookie and start a new cart.

`POST /store/checkout/quote {lines:[{variantId, qty}], discountCode?, stateCode?}` still prices a list without a cart (stateless), with the same totals and errors.

## Sign-in and merging the cart

Customers use the Identity API under `/auth` (all with the key):
- `POST /auth/register {email, password}` → 200
- `POST /auth/login {email, password}` → `{tokenType:"Bearer", accessToken, expiresIn, refreshToken}`
- `POST /auth/refresh {refreshToken}` → new tokens
- `POST /auth/forgotPassword {email}`, `POST /auth/resetPassword {email, resetCode, newPassword}`

**Email links.** The API's emails link to the storefront, never to the API. Set these on the API to the storefront's public URL (dev and compose: `http://localhost:3000`):
- `Store__StorefrontUrl`: order emails link to `{StorefrontUrl}/orders/{number}?token={accessToken}`, the guest order page.
- `Email__CustomerConfirmUrl`: the Welcome email (sent on register, and as "Confirm your email" by `POST /auth/resendConfirmationEmail {email}`) links to `{CustomerConfirmUrl}?userId=&code=` (an email change adds `&changedEmail=`). Pass the values on to `GET /auth/confirmEmail?userId=&code=[&changedEmail=]`: 200 (a text body) when confirmed, 401 for a bad or old code or an unknown user. A `userId` that isn't a GUID is a 500, so check its shape first. Signing in doesn't need a confirmed address.
- `Email__CustomerResetUrl`: `POST /auth/forgotPassword {email}` emails a link to `{CustomerResetUrl}?email=&code=`, only for a confirmed address. It answers 200 for any address, so say the same thing for every address. Send the code on as `POST /auth/resetPassword {email, resetCode: code, newPassword}`: 200 when set; 400 `errors.InvalidToken` for a bad, used or old code or an unknown email; 400 `errors.Password…` (Identity's rules) for a weak password. A reset signs out other sessions on their next refresh.
- `resendConfirmationEmail` also answers 200 for any address.

The template's storefront opens these links at `/orders/{number}`, `/account/confirm` and `/account/reset` (and asks for a reset link at `/account/forgot`).

Keep both tokens in httpOnly cookies and refresh before `expiresIn` runs out. Staff accounts can't shop: `/store/me/*` gives them 403.

**At login, merge the guest cart**, then drop the guest cookie:
```json
POST /store/me/cart/merge   {"cartId":"01a2264f-17b0-7b5a-908d-127ca4e8c506","token":"pW1lmTEXfhlFEe5CIZSkMLgrcJ4r-ZiaH0AXfsA6aR8"}
200 {"id":"01a2264f-1ba8-7dc7-848c-d92e6d3bd594","status":"Active",
     "lines":[{"variantId":"01a225df-…","qty":2,"productName":"Daily Multivitamin",…}],
     "stateCode":"27","subtotal":1198.00,"total":1198.00,"tax":{"taxableTotal":1015.25,"cgstTotal":0,"sgstTotal":0,"igstTotal":182.75},…}
```
- The guest quantities are **added** to the customer's lines, capped at 10,000 per line. New lines keep their order. The guest cart becomes `Merged`.
- A cart holds at most 100 lines. Guest lines that would take the customer's cart past 100 are **dropped** without an error. Compare the line counts if you want to tell the shopper.
- The guest cart's discount code and state are taken over only when the customer's cart has none.
- A wrong id or token (or a customer's cart id) is 404. A guest cart already merged or checked out is 409 `cart_closed`. In both cases, drop the guest cookie and carry on.

## Checkout

```
POST /store/carts/{id}/checkout   (X-Cart-Token; a customer's Bearer token is optional and links the order to them)
POST /store/me/cart/checkout      (Bearer)
{ email, address?: {fullName, phone, line1, line2?, city, stateCode, pincode} | addressId?, paymentMethod, buyerGstin? }
```
```json
POST /store/me/cart/checkout
{"email":"customer@demo.local","address":{"fullName":"Ananya Rao","phone":"9820014471","line1":"14 Lake View Road","city":"Pune",
 "stateCode":"27","pincode":"411001"},"paymentMethod":"UPI"}
201 Location: /store/orders/1007
{"number":"1007","accessToken":"3xFESKtTZ0W3SV9Fjc2gwY9dquuVA5JKIPBoniI59dc","total":1198.00}
```
- This is the same code path as `POST /store/orders` (the stateless version, which takes `lines` and `discountCode` in the body). The validation, stock, discount and GST snapshot are identical. The lines and discount come from the cart.
- Send exactly one of `address` and `addressId`. `addressId` needs the customer's token (401 without it, 404 if it isn't theirs). The pincode is 6 digits, `stateCode` comes from `/store/states`, and `buyerGstin` is 15 characters (e.g. `29ABCDE1234F1Z5`).
- `paymentMethod` must be one of `/store/settings` `paymentMethods`.
- **Keep `accessToken`.** It is the only way a guest can open the order again, and it is never returned again. Put it in the confirmation link: `/orders/{number}?token={accessToken}`.
- **After a 201, clear the guest cart cookie.** The cart is now `Converted`. A customer's next `GET /store/me/cart` is already a new cart.
- Everything happens in one transaction. Stock is taken with a conditional update, so the last unit is never oversold. The cart becomes `Converted` in the same transaction, and two checkouts of one cart make one order: the other gets 409 `cart_closed`. The order is exactly the cart as checkout read it. If the cart changed after that (another tab edited it mid-checkout), checkout is 409 `concurrency`, nothing is ordered and the cart stays Active. Re-read the cart, show it and let the shopper confirm again.
- On 409 `out_of_stock`, `unavailable` (with `lines:[{variantId, code}]`) or `discount_invalid` (with `reason`), the cart stays Active. Re-read it to show the line errors, then let the shopper fix it and try again.
- Empty cart: 400 `errors.lines`.

## Order page

The guest link is `/orders/{number}?token=…`. Customers can also use `/store/me/orders/{number}`.

| Guest (token) | Customer (Bearer) | |
|---|---|---|
| `GET /store/orders/{number}?token=` | `GET /store/me/orders/{number}` | order detail |
| `GET /store/orders/{number}/upi-qr.svg?token=` | `GET /store/me/orders/{number}/upi-qr.svg` | UPI QR (SVG) for the balance due, or 404 when nothing is due by UPI |
| `GET /store/orders/{number}/invoice.pdf?token=` | `GET /store/me/orders/{number}/invoice.pdf` | invoice PDF (a tax invoice, or a receipt when the store has no GSTIN), 404 until the order has shipped |
| `POST /store/orders/{number}/cancel?token=` | `POST /store/me/orders/{number}/cancel` | cancel (below) |
| `POST /store/orders/{number}/pay?token=` | `POST /store/me/orders/{number}/pay` | test card payment of an `Online` order (below) |

A wrong number, a wrong token and another customer's order are all the same 404. Proxy the QR and PDF through a Route Handler, since the browser has no key.

```
OrderDetail { number, createdAt, email, status, paymentStatus, paymentMethod,
  lines:[{variantId, productName, variantName, sku, unitPrice, quantity, lineTotal, lineDiscount, hsnCode, gstRate, taxableValue, cgst, sgst, igst,
          productSlug, image, options}],
  subtotal, discountCode, discountTotal, shippingTotal, total, amountPaid, amountRefunded, returnedTotal, balanceDue,
  shippingAddress:{fullName, phone, line1, line2, city, stateCode, pincode}, buyerGstin, placeOfSupply,
  tax:{taxableTotal, cgstTotal, sgstTotal, igstTotal, shippingTaxable, shippingCgst, shippingSgst, shippingIgst},
  upiLink, invoice: null | {number, date, kind} }
```
```json
GET /store/orders/1001?token=…   (one line)
{"variantId":"01a22688-065a-7ff3-90fe-da40ebfaeeb5","productName":"Daily Multivitamin","variantName":"60 tablets","sku":"MV-60","unitPrice":599.00,
 "quantity":2,"lineTotal":1198.00,"lineDiscount":0.00,"hsnCode":"2106","gstRate":18.00,"taxableValue":1015.25,"cgst":0.00,"sgst":0.00,"igst":182.75,
 "productSlug":"daily-multivitamin","image":null,"options":{"Pack":"60 tablets"}}
```
- A line's `productSlug`, `image` (the product's first image) and `options` (the variant's) are snapshots taken when the order is placed, so later product edits never change them; orders placed before they existed have `""`, `null` and `{}`.
- `status`: `Pending → Confirmed → Shipped → Delivered`, or `Cancelled`. `paymentStatus`: `Unpaid`, `PartiallyPaid`, `Paid`, `PartiallyRefunded` or `Refunded`. Payments are recorded by staff.
- `upiLink` (`upi://pay?pa=demostore@okhdfcbank&pn=Demo%20Store&am=1198.00&cu=INR&tn=Order%201007`) is set while a UPI order has a balance due. On mobile, make it a link (it opens the UPI app). On desktop, show the QR.
- `invoice` is set once the order has shipped. Link to the PDF.

**Cancelling.** A shopper can cancel a **Pending** order that holds no money. The stock goes back, the order's timeline gets "Cancelled by the customer", and the response is the updated detail (`"status":"Cancelled","balanceDue":0`).
- Not Pending: 409 `invalid_transition`. Offer "contact the store".
- A payment is recorded on it: 409 `money_held`. Staff cancel it and refund.
- Raced with a staff change: 409 `concurrency`. Reload.

Show the Cancel button only while `status` is `Pending` and `amountPaid − amountRefunded` is 0.

**Paying online (test).** When the store offers `Online`, the order is placed unpaid as usual, then paid with `{cardNumber, expiry, cvc, name}`. It stands in for a real gateway: no money moves. It pays the whole `balanceDue`, records the payment (method `Online`, reference `TEST-… card ••••4242`; the full number and CVC are never kept), sends "Payment received" and returns the updated detail.
- Card number 12–19 digits (spaces ignored), expiry `MM/YY` not passed, CVC 3–4 digits, a name: else 400 on that field.
- A number ending `0002` is declined: 402 `payment_declined`. The failed attempt is kept; the shopper can try again.
- 409 `not_online` (another method), `invalid_transition` (cancelled), `already_paid` (nothing due) or `concurrency`.

## Customer account

- **Orders:** `GET /store/me/orders?status=&page=&pageSize=` gives `{items:[{number, createdAt, status, paymentStatus, total, balanceDue, itemCount}], total, page, pageSize}`, newest first. `status` is one of the order statuses (anything else is 400). Guest orders placed with the same email are not listed.
- **Saved addresses:** `/store/me/addresses`:
  - `GET` lists them, default first. Each item is `{id, label, fullName, phone, line1, line2, city, stateCode, pincode, isDefault}`.
  - `POST` and `PUT /{id}` take `{label?, fullName, phone, line1, line2?, city, stateCode, pincode}`.
  - `DELETE /{id}`.
  - `POST /{id}/default` makes it the default.

  The first address saved becomes the default, and a customer can keep at most 50. At checkout, send `addressId`. The order keeps its own copy, so later edits never change it.

## Errors

Every error is a ProblemDetails body.
- **400:** a ValidationProblem, `{"errors":{"field":["message"]}}`. Mark the field.
- **401:** no key, or a customer route without a token.
- **403:** a staff token on a customer route, or staff placing an order.
- **404:** missing, or not yours. A wrong token looks the same.
- **429:** rate limited (`Retry-After`).
- **409:** carries a `code`:

| `code` | Where | What to do |
|---|---|---|
| `cart_closed` | any cart change, checkout or merge of a Converted or Merged cart | drop the cart cookie and start a new cart (a customer's next `GET /store/me/cart` is fresh) |
| `concurrency` | a cart or order changed by another request at the same moment (including a cart edited during its checkout) | reload and retry |
| `out_of_stock` | checkout: stock ran out (`lines` says which, when known) | re-read the cart, show line errors |
| `unavailable` | checkout: a product was unpublished or deleted (`lines:[{variantId, code}]`) | same |
| `discount_invalid` | checkout: the code stopped working (`reason`) | remove or change the code |
| `invalid_transition` | cancel: the order is past Pending | "contact the store" |
| `money_held` | cancel: a payment is recorded | "contact the store" |

```json
{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.10","title":"This cart has already been checked out or merged","status":409,"code":"cart_closed","traceId":"00-…"}
```
