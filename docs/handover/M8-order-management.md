# M8: order management, payments, UPI, customers, dashboard

The API part is `task-M8b` (commit 3407e34, merged in d09cef1). This part adds the admin screens: the order detail page (General, Shipping and Payments tabs), Customers, and the Dashboard. It also fills the orders list gaps and fixes the items carried from the M6/M7 admin review. Screenshots at 1440x900 and 390x844 are in `docs/screens/m8/`.

## Try it yourself
Run `docker compose up -d --build` (the API needs the `Payments` migration), then `pnpm --dir admin dev`. Open http://localhost:3001 and log in as `owner@demo.local` / `Passw0rd!`. Compare each screen with `docs/mockups/admin-redesign.html` (`#orders/edit`, `#orders/edit/shipping`, `#orders/edit/payments`, `#customers`, `#customers/edit`, `#dashboard`).

UPI needs `Store__PaymentMethods` to include `UPI`, plus `Store__UpiId` and `Store__UpiPayee` (the e2e stack sets `COD,BankTransfer,UPI`, `demostore@okhdfcbank` and `Demo Store`). The dev `docker-compose.yml` lists only `COD,BankTransfer`, so add them to try UPI.

1. Place an order as in M7's handover (step 2), with `"paymentMethod":"UPI"` and `"qty":2`. The product's stock drops by 2 (Products, Variants table).
2. **Dashboard** (`/`): revenue for the last 7 and 30 days, orders in the last 7 days with today's count, and a link that says how many orders are waiting to be confirmed. Low stock lists tracked variants at or under their level, and each row opens the product. Latest orders shows the newest five.
3. **Orders**: the search box takes an email or an order number (`#1042`). Payment, From and To filter the list. The dates are IST days and inclusive. The status tabs keep every filter. Use **Clear filters** to reset.
4. Open the order. **General** shows the items, totals and GST split. The **Status** card has the next steps the API allows ("Mark as confirmed"), plus **Cancel order**. Press **Mark as confirmed**: the toast says "Status changed." and the **Timeline** shows "Status changed: Pending → Confirmed" with your email.
5. Type a note and press **Add note**. It appears at the top of the timeline. Notes can't be edited or deleted.
6. **Payments**: the "Collect ₹… by UPI" card shows the QR code (served by the admin route `/orders/{number}/upi-qr`), the `upi://` link and **Copy link** (JavaScript only). Record a **Failed** UPI attempt: it is listed, but "Paid, successful payments only" doesn't change. Record ₹300 by **Bank transfer**: the payment becomes Partially paid, and the QR now asks only for the rest.
7. Try to record more than the balance: "That's more than the balance due. The balance due is ₹…". What you typed stays in the form.
8. **Refund** (shown while the order holds money): refund ₹100. The Payments list shows "Refund by Bank transfer, −₹100".
9. **Shipping**: change the state to Maharashtra and press **Save address**. The toast shows the event text: "Delivery address changed (state 29 → 27; tax split changed)". The General tab's GST line now says IGST. For an order with a customer, **Saved addresses** lists their addresses: pick one and press **Use this address**. Once the order ships, the address is locked.
10. **Cancel order** on an order that holds money: the confirming card pre-fills the held amount and asks for the refund method and reference. **Cancel and refund ₹…** refunds and cancels in one step, then shows Cancelled and Refunded, and the stock comes back. Without money held, the button just says **Cancel order**.
11. **Customers**: search by name or email. A customer's **Overview** shows their orders, details, amount spent and **Access** (Blocked). Block a customer and **Save changes**: they can't log in any more. **Addresses** shows their saved addresses, read-only.
12. Turn JavaScript off. Every form on these screens is a plain form post, so status changes, notes, payments, refunds, cancel, the address change and blocking all still work. The e2e tests cover notes and status changes. The QR still shows. Copy link is hidden.
13. Permissions:
    - **orders.view** only: the order is read-only, with no buttons and no forms. The QR still shows and the address fields are disabled.
    - **customers.view** only (the seeded Staff role): the customer page shows Active or Blocked, with no checkbox.
    - Without **orders.view**: no Dashboard. The user lands on their first section.

## Admin routes added
- `/orders/[number]`: `?tab=` General (default), `shipping` or `payments`. `?cancel=1` swaps the Status card for the confirming Cancel card. `?saved=` is the flash.
- `/orders/[number]/upi-qr`: a route handler that proxies `GET /admin/orders/{number}/upi-qr.svg` through the server `api()`. It returns `image/svg+xml` with `no-store` and a locked-down CSP, or 404 when nothing is due by UPI.
- `/customers` (search and pages) and `/customers/[id]` (`?tab=addresses`).
- `/` is now the real dashboard.
- `orders/[number]/actions.ts` holds the Server Actions: `changeStatus`, `cancelOrder`, `recordPayment`, `recordRefund`, `changeAddress` and `addNote`. Each redirects back with a flash on success. On failure it returns `{error, field, values}`:
  - `409 concurrency` → "This order changed since you opened it. Reload to see the latest."
  - `invalid_transition`, `money_held`, `over_refund` and `over_balance` → plain sentences. The amount rules add the API's limit.
  - A 400 marks its field. A 403 reads as a permission problem.
- `orders/labels.ts`: the status and payment tones and labels, and the payment methods offered (UPI, Cash on delivery, Bank transfer, Cash; refunds leave out COD).
- Kit:
  - `Facts` and `Sums` (`components/ui/facts.tsx`);
  - `DataTable bare` (no card frame, inside a titled `Card flush`);
  - `withFlash` adds `&saved=` when the path already has a query.

  All of these are documented in `DESIGN.md`.
- `lib/schema.d.ts` was regenerated from the M8 API.

## Carried from the M6/M7 admin review (commit `fix(m6/m7): …`)
1. `delete_used_discount_without_javascript_shows_in_use`: with JavaScript off, deleting a used discount shows "This discount has been used. Deactivate it instead.".
2. A discount's Ends is now sent as 23:59:59.999 IST. A date that isn't `yyyy-MM-dd`, or isn't a real day, is the field error "Enter a date as year, month and day." instead of a RangeError (`bad_date_shows_field_error`).
3. The product form clears the refused-image message on the next post (`refused_image_message_clears_on_the_next_action`).
4. The orders search is labelled "Search by email or order number". `orders_list_pages_through_results` pages through 21 orders.

## Entities and migrations added
None in this part. Backend untouched.

## Test counts
- API: 356 (`dotnet test backend`), unchanged.
- UI: 94 (`pnpm --dir admin test:e2e`), all passing. There were 74 before, so 20 are new:
  - `order-flow.spec.ts`: `full_order_lifecycle`, `cancel_unpaid_restocks`, `edit_shipping_state_adds_timeline_entry`, `add_staff_note_appears_in_timeline`, `add_note_and_change_status_without_javascript`, `view_only_staff_sees_order_read_only`
  - `payments.spec.ts`: `cancel_with_deposit_requires_refund`, `failed_payment_listed_not_counted`, `overpayment_shows_balance_error_and_keeps_input`, `upi_order_shows_qr_and_link_for_balance`
  - `customers.spec.ts`: `customer_tabs_overview_and_addresses`, `block_customer`, `staff_views_customers_without_block`
  - `dashboard.spec.ts`: `dashboard_shows_low_stock_and_latest`, `dashboard_needs_orders_view`
  - `orders-visible.spec.ts`: `orders_list_pages_through_results`, `orders_list_filters_by_payment_and_dates`
  - `discounts.spec.ts`: `delete_used_discount_without_javascript_shows_in_use`, `bad_date_shows_field_error`
  - `products.spec.ts`: `refused_image_message_clears_on_the_next_action`

## Deviations from the plan (and why)
- **No Guest chip in the orders list.** `AdminOrderItem` doesn't say whether an order has a customer, and the backend was out of scope. The chip is on the order page instead (header and Customer card), where `customer` is null for a guest. **API gap:** add `customerId` (or `isGuest`) to `AdminOrderItem`, and the list can show it with one line.
- **The date range is sent as IST days (`yyyy-MM-dd`), not as UTC instants.** The list API takes `from` and `to` as `DateOnly` IST days and converts them itself, so UTC instants would not bind.
- **"Cancel dialog" is a URL step** (`?cancel=1`), which swaps the Status card for a confirming card. It works without JavaScript and needs no new kit component. The refund amount is read-only, because the API always refunds exactly what is held. The card posts the amount it showed (`expectedHeld`); if more money landed since, the API answers 409 `concurrency` instead of refunding an amount nobody confirmed (final review m-1).
- **Notes card becomes Timeline**: a composer above the events, newest first, each with its time in IST and `byEmail` (spec: append-only).
- **The Returns tab isn't shown.** It comes with returns (M8.6). The Invoice tab came with invoices in M8.5.
- **Item rows don't link to their products.** The order line snapshot has no product id.
- **Amount label** is "Amount", not the mock-up's "Total", for a payment.
- **Dashboard figures:** the mock-up's three figures, plus today's count in the orders label. `ordersToday` has no figure of its own.

## Known gaps
- API gap: no `customerId`/`isGuest` on the order list item (see above).
- `Store:UpiId` is read from the `pa=` of the link ("Paying to …"). There is no settings endpoint for it.
- The dashboard's low stock is capped at 10 with no total (API).
- The dev `docker-compose.yml` doesn't enable UPI.

## Notes for the next module
- Returns (M8.6): add a `?tab=returns` view to `orders/[number]/page.tsx` (add it to `TABS`). Follow the same pattern as payments: a Server Action in `actions.ts` using `fail()` and `done()`, and a form in `order-forms.tsx` keyed by a count so it starts empty after a save.
- Invoice (built in M8.5): the same, plus the PDF download as a route handler like `upi-qr/route.ts`.
