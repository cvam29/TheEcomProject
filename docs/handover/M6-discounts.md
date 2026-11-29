# M6: discounts

Discount codes. The API part is `task-M6b` (commit 0329c98, merged); this part adds the admin screens. Screenshots are in `docs/screens/m6/`.

## Try it yourself
`docker compose up -d --build` (the API needs the `Discounts` migration), `pnpm --dir admin dev`, open http://localhost:3001 and log in as `owner@demo.local` / `Passw0rd!`. Compare with `docs/mockups/admin-redesign.html` (`#discounts`, `#discounts/edit`).

1. **Discounts** (sidebar, under Sales): empty at first, with one sentence and **New discount**.
2. **New discount**: code `first200` (lower case on purpose), Type **Fixed amount**, Value 200, Minimum order 1499, Maximum uses 500, Starts 1 Nov 2026, Ends 31 Dec 2026. Press **Create discount**. The list shows `FIRST200`, "₹200 off", "₹1,499", "1 Nov 2026 to 31 Dec 2026", "0 of 500" and a status dot.
3. Create `FIRST200` again: the Code field says "That code is already in use." (the API checks case-insensitively).
4. New discount, Type **Percentage**, Value 101: "A percentage can be at most 100" under Value. Set Ends before Starts: "End must be after start" under Ends. What you typed stays.
5. Open a discount, untick **Active**, **Save changes**: the list says Inactive. Statuses are Active, Scheduled (starts later), Ended, Used up and Inactive.
6. **Delete discount** removes an unused one. For a used one (place an order with the code, see M7) the card says "This discount has been used. Deactivate it instead."
7. Turn JavaScript off: create, save and delete still work (plain form posts).
8. Staff with only **Discounts: view** see the list and a read-only discount (greyed fields, no Save, no Delete, no New discount). Staff without either permission have no Discounts link, and `/discounts` shows the 403 page.
9. At 390px the Minimum order, Runs and Used columns drop out of the list.

## Endpoints added
None in this part. The admin uses `GET/POST /admin/discounts` and `GET/PUT/DELETE /admin/discounts/{id}`. This part adds `.Produces<…>()` metadata to the discount endpoints (no behaviour change) so `src/lib/schema.d.ts` types them; the schema is regenerated and also now contains the M7 order and checkout endpoints.

## Admin routes added
- `/discounts`, `/discounts/new`, `/discounts/[id]` (form, availability, delete).
- `lib/utils.ts`: `istDate`, `istDateTime`, `istInputDate` (dates in India time); `money()` (already there) formats ₹ with Indian grouping.
- `lib/flash.ts`: discount-created / discount-saved / discount-deleted.

## Entities and migrations added
None in this part.

## Test counts
- API: 281 (`dotnet test backend`), unchanged.
- UI: 74 (`pnpm --dir admin test:e2e`), all passing (includes the M3 fix tests and M7). New in `e2e/discounts.spec.ts`: `create_percent_discount_with_window`, `percent_over_100_shows_error`, `deactivate_discount`, `delete_discount_without_javascript`, `staff_cannot_see_discounts_nav`, `view_only_staff_sees_read_only_discounts`.

## Deviations from the plan (and why)
- **Dates, not date-times.** Starts and Ends are calendar days in India time, as the mock-up shows: Starts means the start of that day, Ends the end of it (23:59:59).
- **The admin sends the window as UTC instants.** The API stores `timestamptz` and Npgsql refuses a `+05:30` offset (the request is a 500). The admin converts with `new Date(…+05:30).toISOString()`. See Known gaps.
- **"Percent at most 100" is not a `max` attribute** on the Value input, so the API's message shows with and without JavaScript instead of a browser tooltip.
- **Active sits in a side card**, as on collections, not in the main column.
- **The unpaged list** is as in the API (tens of codes).

## Known gaps
- **API gap (not fixed, backend is out of scope here):** `POST/PUT /admin/discounts` with a non-UTC offset in `startsAt` or `endsAt` returns 500. The API should call `.ToUniversalTime()` on both. The admin avoids it, but any other client sending `+05:30` hits it.
- A discount's usage count is not editable; lowering Maximum uses under the used count makes it Used up.

## Notes for the next module
- Checkout (M7) looks codes up with `Trim().ToUpperInvariant()` and reports `discountError`: `not_found | inactive | not_started | expired | used_up | min_subtotal`.
