# Product reviews — design (2026-12-02)

## Why
Shoppers deciding on a product want to hear from people who bought it. Reviews were a non-goal in the foundation spec (§2); the user asked for them on 2026-12-01.

## Decided with the user
- Only verified buyers review: the order must be **Delivered** and contain the product.
- 1–5 stars, one review per buyer per product. Live as soon as it is posted.
- Staff can hide (and unhide) a review from an admin page.
- Guests review **from their order link** (`/orders/{number}?token=…`), account holders from `/account/orders/{number}`. Same form on both. (Picked over account-only and a post-delivery email link.)
- New `reviews` table and migration: approved.

## Approaches considered
1. **Order-link form (picked):** reuses the order token check that guest order view and cancel already use; covers guests and accounts in one path; no new email.
2. Account-only: less code, but guests can never review.
3. Review link in a post-delivery email: option 1 plus a new template. Can be added later on top of 1.

## Design
**Data.** `Review`: Id, ProductId (FK → Product, cascade), OrderId, Email (the order's email, lower-cased), DisplayName, Rating (1–5), Body (optional, ≤ 2000 chars), Hidden, CreatedAt. Unique index on (ProductId, Email): that is "one per buyer per product", for guests and accounts alike.

**Store API.**
- `POST /store/orders/{number}/reviews?token=…` and `POST /store/me/orders/{number}/reviews` with `{ variantId, rating, body }`. The variant must be a line of that order, the order must be Delivered; the product is resolved from the variant. Wrong number/token → 404 (as today). Not delivered → 409. Already reviewed → 409 `already_reviewed`. Bad rating/body → 400.
- The existing order detail responses gain an optional `ReviewedVariantIds` (same `with { … }` pattern as `UpiLink`/`Invoice`) so the order page knows which lines to show the form on. Additive only.
- `GET /store/products/{slug}/reviews?page=` → `{ average, count, items: Paged<…> }`, visible reviews only, newest first.

**Admin API.** `GET /admin/reviews?page=` (products.view), `POST /admin/reviews/{id}/hide` and `/unhide` (products.manage). No new permission.

**Storefront.**
```
Product page                      Order page (Delivered order)
Whey Isolate  ★★★★☆ 4.3 (12)      Whey Isolate · 1 kg
...                                 Rate it  ☆☆☆☆☆  [optional text] [Post]
Reviews                           Creatine · 250 g
★★★★★ Ananya R. · 2 Dec            ✓ You reviewed this
"Mixes well..."
```

**Admin.** "Reviews" nav entry: table of product, stars, text, name, date, Hidden badge, Hide/Unhide button.

## My calls (correct if wrong)
- DisplayName is the shipping address name shortened to "First L." The buyer's email and full name are never shown publicly.
- Hidden reviews don't count in the average.
- Rating required, text optional.

## Non-goals
Editing or deleting your own review, photos, helpful votes, replies, ratings on product cards or sorting by rating, review-request emails, a moderation queue.

## Anti-goals
A non-buyer can post a review. A buyer's email or full name leaks onto the product page.
