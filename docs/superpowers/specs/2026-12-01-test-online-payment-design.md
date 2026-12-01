# Test online payment — design

## Intent
A shopper can pay online at checkout with dummy card details. The payment is recorded on the order without staff, and the
shopper sees the order as confirmed and paid, with the usual emails. It stands in for a real gateway (Razorpay or similar) later.

## Goals
- New payment method `Online` ("Card (test payment)") offered at checkout.
- Order is placed first (Unpaid, as today), then paid in a second step, the same shape as a real gateway.
- Paying records one `OrderPayment` row (Method `Online`, Result Successful) for the balance due, and sends "Payment received".
- A test card ending `0002` is declined: a Failed row is kept, the shopper sees why and can retry.
- After paying, the order page says the payment was received and shows "Paid".

## Non-goals
- A real gateway, webhooks, refunds to card, 3-D Secure.
- Storefront redesign (separate job).

## Anti-goals
- Never store or log the full card number or the CVC. Only the last 4 digits and a fake transaction id are kept.

## Approaches
- A. Card fields on the checkout form, order placed and paid in one request. Smallest, but rewritten when a real gateway arrives.
- **B. Picked.** Place the order, then pay it in a separate step through a new store endpoint. Matches a real gateway's flow.

## Design
**API** (new, additive):
- `POST /store/orders/{number}/pay?token=…` (guest) and `POST /store/me/orders/{number}/pay` (customer).
  Body `{ cardNumber, expiry, cvc, name }`. Same 404 rules as cancel (wrong number or token look alike).
- 400 on bad fields (12–19 digits, `MM/YY` not past, 3–4 digit CVC, a name).
- 409 `not_online` (the order's method isn't Online), `invalid_transition` (cancelled), `already_paid` (nothing due), `concurrency`.
- 402 `payment_declined` for the decline card, after saving the Failed row.
- 200 with the order on success. Row reference `TEST-<12 hex> card ••••1234`, event "Payment received: ₹X by Online (…)".
- `Store:PaymentMethods` gains `Online` in docker-compose (dev and e2e) and the test factory. The default stays `COD`.

**Storefront**:
- `Online` added to `PAYMENT_METHODS`.
- Checkout's redirect is unchanged: the order page is the pay page while an Online order has a balance due. The payment panel
  holds the card form, so a shopper who leaves can come back and pay. *My call: smaller than a separate pay page, same flow.*
- Paying redirects to the order page with `?paid=1`: "Payment received. Your order is confirmed."

## Left to the builder
Copy, field layout, and the exact test-card hint text.
