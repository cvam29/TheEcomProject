# Test online payment — design

## Intent
A shopper pays online at checkout with a test card, as in a usual checkout: the card is charged, then the order is created
(Pending, Paid) and the shopper lands on the order confirmation. It stands in for a real gateway (Razorpay or similar) later.

## Goals
- New payment method `Online` ("Card (test payment)") at checkout, with the card fields on the checkout page, filled with the test card.
- Place order charges the card first; only a successful charge creates the order, `Pending` and `Paid`, with one payment row.
- A test card ending `0002` is declined: no order, the cart stays as it was, the checkout says why.
- After placing, the order page confirms it: "Thank you for your order. We received ₹X by Card (test payment)."
- One email: the existing order confirmation.

## Non-goals
- A real gateway, webhooks, refunds to card, 3-D Secure. Paying later for an unpaid order.
- Storefront redesign (separate job).

## Anti-goals
- Never store or log the full card number or the CVC. Only the last 4 digits and a fake transaction id are kept.

## Approaches
- **A. Picked (by the user, after trying B).** Card fields on the checkout form; place-order charges, then creates the order, in one request.
- B. Place the order unpaid, then pay on the order page. Built first, then replaced: the user wants the usual order of steps,
  payment before the order exists.

## Design
**API:** `POST /store/orders` and `POST /store/carts/…/checkout` take an optional `card {cardNumber, expiry, cvc, name}`, required
for `Online` and ignored otherwise. 400 per `card.<field>`. Inside the existing place-order transaction, after stock and discount,
a decline returns 402 `payment_declined` (rolled back: no order, stock, discount or cart change). A success adds the payment row
(`TEST-<12 hex> card ••••1234`) and the "Payment received" event, and the order commits Paid. `Store:PaymentMethods` gains `Online`
in docker-compose (dev and e2e) and the test factory; the default stays `COD`.

**Storefront:** `Online` in `PAYMENT_METHODS`; card fields in the checkout's Payment panel, shown by CSS only while Card is picked
(works without JavaScript), defaulting to `4242 4242 4242 4242`, `12/34`, `123`, `Test Card`. The "placed" notice on the order page
becomes the confirmation and names the amount received when the order is paid.
