# Test Online Payment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shoppers pay an `Online` order with dummy card details; the payment is recorded and the order page confirms it.

**Architecture:** Two new store routes (guest with token, customer via session) call one `PayAsync` in a new `OnlinePayment.cs`,
which validates the card, appends an `OrderPayment` row, recalculates money with `OrderMoney.Recalculate`, saves under the order's
xmin and sends `PaymentReceived`. The storefront shows a card form in the order page's payment panel for unpaid Online orders.

**Tech Stack:** .NET 10 Minimal API + EF Core/Postgres, xUnit + Testcontainers; Next.js 16 server actions, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-test-online-payment-design.md`

## Global Constraints
- Never store or log the full card number or CVC. Reference is `TEST-<12 hex> card ••••<last4>`.
- Decline card: number ending `0002` → 402 `payment_declined`, Failed row kept.
- `Store:PaymentMethods` default stays `["COD"]`; `Online` is added only in compose files and the test factory.
- No change to existing routes' behaviour.

## Review Focus
- Double submit / two tabs paying at once → second gets 409 `already_paid` or `concurrency`, never two Successful rows. (Task 1 test)
- Paying a cancelled order → 409 `invalid_transition`. (Task 1 test)
- Expiry in the past or malformed (`13/30`, `1/30`) → 400 on `expiry`. (Task 1 test)
- Card number with spaces (`4242 4242 4242 4242`) → accepted, spaces ignored. (Task 1 test)
- Guest with a wrong or missing token → 404, same as cancel. (Task 1 test)

---

### Task 1: API pay endpoint

**Files:**
- Create: `backend/Ecom.Api/Features/Orders/OnlinePayment.cs`
- Modify: `backend/Ecom.Api/Features/Orders/StoreOrderEndpoints.cs` (map two routes next to cancel)
- Modify: `backend/Ecom.Api.Tests/ApiFactory.cs:31`, `docker-compose.yml:54`, `docker-compose.e2e.yml:33` (add `Online`)
- Test: `backend/Ecom.Api.Tests/OnlinePaymentTests.cs`

**Interfaces:**
- Produces: `POST /store/orders/{number}/pay?token=`, `POST /store/me/orders/{number}/pay`, body `PayRequest(string? CardNumber, string? Expiry, string? Cvc, string? Name)`; 200 → `OrderDetail`.

- [ ] Step 1: Tests in `OnlinePaymentTests` (guest Online order via `Place(f.Anonymous(), Body(..., paymentMethod: "Online"))`):
  `Pay_Succeeds_RecordsMaskedRow_SendsEmail` (200, `paymentStatus`=Paid, `balanceDue`=0, one row Method `Online`, Successful,
  Reference matches `^TEST-[0-9a-f]{12} card ••••4242$`, no row contains `4242424242424242`, mail "We received" sent),
  `Pay_DeclineCard_402_KeepsFailedRow` (still Unpaid, one Failed row), `Pay_Validation_400` (bad number, `13/30`, past expiry, `12`
  cvc, blank name; spaces in number accepted), `Pay_WrongToken_404`, `Pay_NotOnline_409_not_online`, `Pay_Twice_409_already_paid`,
  `Pay_Cancelled_409_invalid_transition`, `MePay_Customer_Works_OtherCustomer_404`.
- [ ] Step 2: `dotnet test backend --filter OnlinePaymentTests` → fails (404 routes).
- [ ] Step 3: Implement `OnlinePayment.PayAsync(AppDbContext db, Order o, PayRequest req, Guid? byUserId, StoreOptions store, Emails emails) : Task<IResult>`; map routes using `TokenMatches` / customer `UserId` like cancel.
- [ ] Step 4: Tests pass; full `dotnet test backend` green.
- [ ] Step 5: Commit.

### Task 2: Storefront pay form and confirmation

**Files:**
- Modify: `storefront/src/lib/orders.ts` (`Online` in `PAYMENT_METHODS`; `payOrder(number, token, card) : Promise<{error?: string; fields?: Record<string,string>}>`)
- Modify: `storefront/src/app/orders/[number]/actions.ts` (`payOrderAction`)
- Create: `storefront/src/components/pay-online.tsx` (client form, mirrors `cancel-order.tsx`)
- Modify: `storefront/src/components/order-view.tsx` (Online branch in `Payment`; `paid` notice)
- Modify: both order pages to pass `paid={sp.paid === "1"}`
- Modify: `storefront/src/lib/schema.d.ts` via `pnpm --dir storefront gen:api`
- Test: `storefront/e2e/checkout.spec.ts` (Online: place → pay with 4242… → "Payment received" + "Paid"; decline card shows error)

- [ ] Step 1: e2e test; run → fails.
- [ ] Step 2: Implement; `pnpm --dir storefront lint`, `tsc`, unit tests, e2e → pass.
- [ ] Step 3: Docs: `docs/STOREFRONT.md` routes. Commit.
