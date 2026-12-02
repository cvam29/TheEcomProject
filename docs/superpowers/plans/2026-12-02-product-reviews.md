# Product Reviews Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Verified buyers rate a delivered product 1–5 stars from their order page; shoppers see the reviews on the product page; staff hide/unhide them in admin.

**Architecture:** One `Review` table keyed unique on (ProductId, Email). One new feature file `Features/Reviews/ReviewEndpoints.cs` holds the store and admin routes, mirroring `CollectionEndpoints` (admin) and `StoreOrderEndpoints` (token / customer pairs). The order detail gains an optional `ReviewedVariantIds`, set the same way `UpiLink`/`Invoice` are. Storefront and admin follow their existing server-action + `ActionForm` patterns.

**Tech Stack:** .NET minimal APIs + EF Core/Postgres, xUnit (`ApiFactory`), Next.js 16 server components + server actions, openapi-fetch, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-product-reviews-design.md`

**Budget (CLAUDE.md):** ~20 files. Schema: +1 table (approved). Public contract: additive only (new routes, optional `reviewedVariantIds` on OrderDetail). New packages, shared code edits, new permissions: 0. **Blast radius A** (additive); the OrderDetail field is additive, so no existing caller changes behaviour. Rollback: revert the commit and drop the `reviews` table via the migration's Down.

**No commits:** the user commits only when asked; steps end at "tests green".

## Global Constraints
- Rating integer 1–5. Body optional, trimmed, ≤ 2000 chars, empty → null.
- One review per (ProductId, lower-cased order Email). Order must be `Delivered`; variant must be a line of that order.
- Public name = "First L." from `ShippingAddress.FullName` (single word → as is). Email and full name never leave the store API.
- Hidden reviews: excluded from store list, count and average; shown in admin.
- Errors: wrong number/token/other customer's order → 404; not delivered → 409 `not_delivered`; already reviewed → 409 `already_reviewed`; bad input → 400 via `Problems.Invalid`.
- Admin: list `products.view`, hide/unhide `products.manage`.

## Review Focus
1. Guest token wrong or missing → 404, same as order view (test in Task 1).
2. Customer posting on another customer's or a guest order with their email → 404 (Task 1).
3. Same buyer, product bought in two orders → second post 409 `already_reviewed` (Task 1).
4. Two variants of one product on the order → both show as reviewed after one post (Task 1, `ReviewedVariantIds`).
5. Draft or archived product → store reviews GET 404, like the product GET (Task 1).

---

### Task 1: Review table + store API

**Files:**
- Create: `backend/Ecom.Api/Data/Review.cs`, `backend/Ecom.Api/Data/AppDbContext.Reviews.cs`, migration `Reviews` (via `dotnet ef migrations add Reviews`)
- Modify: `backend/Ecom.Api/Data/AppDbContext.cs` (call `OnModelCreatingReviews(b)` before `OnModelCreatingStore`)
- Create: `backend/Ecom.Api/Features/Reviews/ReviewEndpoints.cs`
- Modify: `backend/Ecom.Api/Program.cs` (`ReviewEndpoints.Map(app, admin)` next to `InvoiceEndpoints.Map(app, admin)`)
- Modify: `backend/Ecom.Api/Features/Orders/StoreOrderEndpoints.cs` (OrderDetail + the two GET handlers)
- Test: `backend/Ecom.Api.Tests/ReviewTests.cs`

**Interfaces (produces):**
- `class Review { Guid Id; Guid ProductId; Guid OrderId; string Email; string DisplayName; int Rating; string? Body; bool Hidden; DateTimeOffset CreatedAt }`, `DbSet<Review> Reviews`. Index unique (ProductId, Email); index (ProductId, CreatedAt). FK ProductId → Product cascade; FK OrderId → Order restrict.
- `record ReviewRequest(Guid? VariantId, int? Rating, string? Body)`
- `record ReviewItem(Guid Id, string Name, int Rating, string? Body, DateTimeOffset CreatedAt)`
- `record ProductReviews(decimal Average, int Count, Paged<ReviewItem> Reviews)` (Average rounded to 1 dp, 0 when none)
- Routes: `POST /store/orders/{number}/reviews?token=` and `POST /store/me/orders/{number}/reviews` → 201 `ReviewItem`; `GET /store/products/{slug}/reviews?page&pageSize` → `ProductReviews`.
- `OrderDetail` gains `List<Guid>? ReviewedVariantIds = null`; `ReviewEndpoints.ReviewedAsync(AppDbContext db, Order o): Task<List<Guid>>` = the order's variant ids whose product this order's email has reviewed (empty unless Delivered).
- `ReviewEndpoints.ShortName(string fullName): string`.

- [ ] Step 1: Write `ReviewTests` (guest order via `Place(f.Anonymous(), Body(...))`; mark Delivered with `Db(f, db => db.Orders.Where(o => o.Number == n).ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrderStatus.Delivered)))`):
  - `GuestReview_Delivered_Posts_AndShowsOnProduct`: 201; product GET → count 1, average 5, name "Asha R.", no email anywhere in JSON; order GET → `reviewedVariantIds` contains the variant.
  - `Review_NotDelivered_409_not_delivered`
  - `Review_WrongToken_404` and `CustomerReview_OtherCustomersOrder_404`
  - `Review_Twice_409_already_reviewed` (second Delivered order of the same product, same email)
  - `Review_BadRating_400` (0 and 6), `Review_VariantNotOnOrder_400`, `Review_BodyTooLong_400`
  - `CustomerReview_Delivered_Posts`
  - `ProductReviews_InactiveProduct_404`
  - `ShortName` cases: "Asha Rao" → "Asha R.", "Asha" → "Asha", "  Asha  K  Rao " → "Asha R."
- [ ] Step 2: `dotnet test --filter ReviewTests` → fails to compile / FAIL.
- [ ] Step 3: Implement entity, model config, migration, endpoints, OrderDetail wiring.
- [ ] Step 4: `dotnet test --filter ReviewTests` → PASS.

### Task 2: Admin API

**Files:** Modify `ReviewEndpoints.cs`; extend `ReviewTests.cs`.

**Interfaces (produces):**
- `record AdminReviewItem(Guid Id, string ProductName, string ProductSlug, string Name, int Rating, string? Body, bool Hidden, DateTimeOffset CreatedAt)`
- `GET /admin/reviews?page&pageSize` → `Paged<AdminReviewItem>` newest first (products.view)
- `POST /admin/reviews/{id}/hide`, `POST /admin/reviews/{id}/unhide` → 204, 404 unknown id (products.manage)

- [ ] Step 1: Tests `AdminHide_RemovesFromStore_AndAverage`, `AdminUnhide_Restores`, `AdminHide_StaffRole_403` (Staff has products.view only), `AdminHide_UnknownId_404`.
- [ ] Step 2: Run → FAIL. Step 3: implement. Step 4: full `dotnet test` → all PASS.

### Task 3: Storefront

**Files:**
- Regenerate: `storefront/src/lib/schema.d.ts` (`npm run gen:api`)
- Modify: `storefront/src/lib/orders.ts` (`Order.reviewedVariantIds: string[] | null`; `postReview(number, token | undefined, variantId, rating, body): Promise<string | null>` via `orderPath(number, token, "/reviews")`, codes `not_delivered`/`already_reviewed` mapped to sentences like `CANCEL_REFUSED`)
- Modify: `storefront/src/lib/catalog.ts` (`getReviews(slug): Promise<ProductReviews | null>`, first page only)
- Modify: `storefront/src/app/orders/[number]/actions.ts` (`reviewAction`, redirects back like `cancelOrderAction`)
- Create: `storefront/src/components/review-form.tsx` (mirrors `cancel-order.tsx`: `<details>` per unreviewed line, 5 radio stars + textarea, works without JS)
- Modify: `storefront/src/components/order-view.tsx` (a "Rate your items" panel when Delivered: form per unreviewed line, "You reviewed this" otherwise)
- Modify: `storefront/src/app/products/[slug]/page.tsx` (stars + count under the title; "Reviews" section above "More in…")
- Modify: `storefront/src/app/globals.css` (star styles only)
- Test: `storefront/e2e/reviews.spec.ts`: guest order → mark delivered through admin API → post review on order page → see it on product page.

- [ ] Steps: write e2e → run (FAIL) → implement → `npm run lint`, `npx tsc --noEmit`, unit tests, e2e spec → PASS.

### Task 4: Admin page

**Files:** Regenerate `admin/src/lib/schema.d.ts`; create `admin/src/app/(admin)/reviews/page.tsx` (DataTable like `customers/page.tsx`, paged) and `actions.ts` (`setHidden(id, hidden)` → redirect `withFlash("/reviews", "review-hidden" | "review-shown")`); modify `nav.ts` (Catalog group, `Star` icon, perms products.view/manage) and `flash.ts` (two messages).

- [ ] Steps: implement → `npm run lint`, `npx tsc --noEmit` → clean; browser check: hide a review, see it gone from the product page.
