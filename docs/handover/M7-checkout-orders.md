# M7: checkout, orders, GST snapshot, addresses

The API part is `task-M7b` (commit 35e65bb, merged). This part adds the admin orders list. The order detail page comes in M8: rows link to `/orders/{number}`, which is a 404 until then. Screenshots are in `docs/screens/m7/`.

## Try it yourself
`docker compose up -d --build`, `pnpm --dir admin dev`, log in as `owner@demo.local` / `Passw0rd!`. Compare with `docs/mockups/admin-redesign.html` (`#orders`).

1. Make a product **Active** with stock (Products), and find its variant id (`GET /store/products/{slug}`, `variants[].id`).
2. Place a guest order as a storefront would (the key is `API_KEY` in `admin/.env.local`):
   ```
   curl -X POST http://localhost:8080/store/orders -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"lines":[{"variantId":"<id>","qty":1}],"email":"ananya.rao@gmail.com","address":{"fullName":"Ananya Rao","phone":"9820014471","line1":"14 Lake View Road","city":"Bengaluru","stateCode":"29","pincode":"560038"},"paymentMethod":"COD"}'
   ```
   The answer is `{number, accessToken, total}`.
3. **Orders** (sidebar, Sales): the order is there as `#1001` (numbers start at 1001), dated in India time, with "Pending" and "Unpaid" dots and the total in ₹.
4. **Pending** tab, then type part of the email and press **Search**: only matching orders show. Switching tabs keeps the search. **Shipped** shows none yet (the status changes come in M8).
5. `#1042` in the box searches by order number only.
6. At 390px the Placed and Payment columns drop out and the table scrolls inside its card.
7. Staff need `orders.view` (or manage) to see Orders.

## Admin routes added
- `/orders`: status tabs (`?status=`), email or number search (`?q=`), 20 per page (`?page=`, Previous and Next). All of it is plain links and a GET form, so it works without JavaScript.
- Test helper `placeGuestOrder` in `e2e/helpers.ts`; `createProduct` takes a status.

## Checkout and store order API (for storefront builders)
All routes need `X-Api-Key`. JSON is camelCase, enums are strings, money is a number with 2 decimals. 400 is a ValidationProblem `{errors: {field: [msg]}}`. 409 bodies carry `code`.

**Quote: `POST /store/checkout/quote`** (anonymous). Body `{lines:[{variantId, qty}], discountCode?, stateCode?}`. Always 200, business problems inside. Client prices are ignored.
```
{ lines:[{variantId, productId, productName, variantName, sku, unitPrice, qty, lineTotal}],
  subtotal, discountCode, discountTotal, discountError, shippingTotal, total,
  tax: null | {taxableTotal, cgstTotal, sgstTotal, igstTotal},   // only when stateCode is sent
  errors:[{variantId, code}] }                                    // not_found | inactive | out_of_stock | insufficient_stock
```
- A line with an error is left out of `lines` and the totals. Repeated variants are merged.
- `discountError`: `not_found | inactive | not_started | expired | used_up | min_subtotal`. Codes are case-insensitive.
- Shipping is free when `subtotal - discountTotal >= FreeShippingOver` (0 turns free shipping off), otherwise the flat rate.
- 400 for a bad `stateCode`, more than 100 lines, or a qty outside 1 to 10000.

**Place: `POST /store/orders`** (anonymous or a customer; staff get 403). Body:
```
{ lines:[{variantId, qty}], email, address?:{fullName, phone, line1, line2?, city, stateCode, pincode} | addressId?,
  paymentMethod, discountCode?, buyerGstin? }
```
- Exactly one of `address` and `addressId`. `addressId` needs the customer's bearer token (401 without, 404 if it isn't theirs).
- `paymentMethod` must be one of `Store:PaymentMethods` (the e2e stack: COD, BankTransfer, UPI). `buyerGstin` must match the 15-character GSTIN pattern. `stateCode` must be a GST state code. Pincode is 6 digits.
- 201 `{number, accessToken, total}`. **Keep the `accessToken`**: it is the only way a guest can look the order up. Show it in the confirmation link; it is never returned again.
- 409 `out_of_stock` (stock ran out), `unavailable` (a product was archived or deleted; `lines[]` says which), `discount_invalid` (with `reason`). Requote and tell the shopper.
- Everything happens in one transaction: stock is taken with a conditional update, so the last unit is never oversold, and a failure leaves nothing behind.
- The order stores a snapshot: the address, product names, prices, HSN codes, GST rates and the CGST, SGST or IGST split. Later edits to a product or a saved address don't change it. The split is intra-state when the shipping state equals the store's `StateCode`.
- Order numbers are digits from a sequence starting at 1001. Rolled-back orders leave gaps.

**Look up: `GET /store/orders/{number}?token=`** returns the order detail; a wrong number or token is the same 404. Customers: `GET /store/me/orders?page=` (paged: `{items,total,page,pageSize}`) and `GET /store/me/orders/{number}` (another user's order is 404; a guest order with the same email is not listed).
```
OrderDetail { number, createdAt, email, status, paymentStatus, paymentMethod,
  lines:[{variantId, productName, variantName, sku, unitPrice, quantity, lineTotal, lineDiscount, hsnCode, gstRate, taxableValue, cgst, sgst, igst}],
  subtotal, discountCode, discountTotal, shippingTotal, total, amountPaid, amountRefunded, returnedTotal, balanceDue,
  shippingAddress, buyerGstin, placeOfSupply,
  tax:{taxableTotal, cgstTotal, sgstTotal, igstTotal, shippingTaxable, shippingCgst, shippingSgst, shippingIgst} }
```
Statuses: Pending, Confirmed, Shipped, Delivered, Cancelled. Payment: Unpaid, PartiallyPaid, Paid, PartiallyRefunded, Refunded. A new order is Pending and Unpaid.

**Saved addresses: `/store/me/addresses`** (customer only): `GET` list (default first), `POST`, `PUT /{id}`, `DELETE /{id}`, `POST /{id}/default`. Item `{id, label, fullName, phone, line1, line2, city, stateCode, pincode, isDefault}`. The first address is the default; max 50.

**GST state list:** there is no `GET /store/states` yet (M8). Until then a storefront needs its own list of GST state codes (01 to 24, 26, 27, 29 to 38, 97).

**Admin list: `GET /admin/orders?q=&status=&paymentStatus=&from=&to=&page=&pageSize=`** (`orders.view`). `from` and `to` are IST days (`yyyy-MM-dd`), inclusive.

## Entities and migrations added
In the API part: migration `Orders` (Orders, OrderLines, OrderEvents, CustomerAddresses, the `order_numbers` sequence). None in this part.

## Test counts
- API: 281 (`dotnet test backend`), unchanged.
- UI: 74 (`pnpm --dir admin test:e2e`), all passing (includes the M3 fix tests and M7). New in `e2e/orders-visible.spec.ts`: `api_placed_guest_order_appears_in_admin`.

## Deviations from the plan (and why)
- **Filter tabs are inline links, not the `Tabs` component.** `Tabs` is the underlined detail-page kind and drops the search when you switch; the orders tabs keep `?q=`. Styled like the mock-up's pills.
- **Customer column shows the email only**; the list item doesn't say whether the order is a guest's, so there is no Guest chip yet.
- **The order number is a link to `/orders/{number}`**, which 404s until M8.
- No date-range filter in the UI yet (the API supports it).

## Known gaps
- Order detail, status changes, payments, returns and invoices: M8.
- Payment filter (`paymentStatus`) isn't in the UI.

## Notes for the next module
- M8's detail page lives at `(admin)/orders/[number]/page.tsx`; the list already links to it.
- Dates in India time: use `istDate` / `istDateTime` from `lib/utils.ts`. Money: `money()`.
