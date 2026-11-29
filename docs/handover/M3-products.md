# M3: products

Products with variants, stock, a rich-text description, GST fields and images. The API part is `task-M3b` (commits 54548f6 and 51ed4b5); this part adds the admin list and editor. Screenshots are in `docs/screens/m3/`.

## Try it yourself
Rebuild the API so it has the M3 migrations and seeds the demo products: `docker compose up -d --build` (the dev compose sets `Seed__Preset: supplements`). Then `pnpm --dir admin install`, `pnpm --dir admin dev`, open http://localhost:3001 and log in as `owner@demo.local` / `Passw0rd!`. Compare with `docs/mockups/admin-redesign.html` (`#products`, `#products/edit`).

1. **Products** (sidebar, under Catalog): the three demo products, each with a box icon (no images yet), its variant count, type, category, a status dot, the price ("from ₹3,499" when variants differ) and the total stock.
2. Type "whey" in the search box and press **Search**: only Whey Protein Isolate. A SKU works too ("MV-60").
3. **New product.** Pick **Product type** "Supplement": the page reloads its form and the Attributes card shows Brand, Goal, Diet, Servings and Expiry. Fill a name, a category, a SKU and a price.
4. Press **Add variant**: a second row appears and the first row keeps what you typed. The × at the end of a row removes it (not the last one).
5. **Add images:** choose a PNG or JPEG. It uploads straight away and shows as a thumbnail. The × on a thumbnail removes it.
6. In the description, type a sentence, select it and press **B**, then press Enter and the bulleted-list button. Save, reopen: the bold text and the list are still there.
7. On the dev stack the store has no GSTIN, so HSN code and GST rate are optional (rate "None" means 0). On the e2e stack (`Store__Gstin` set) saving without them shows "HSN code is required for a GST-registered store" under the field.
8. Open a product and change **Product type** to another type: a note in Attributes says which values saving drops (for example "Brand (Demo Nutrition)"). Change it back: the values return and the note goes. Save with the new type to drop them.
9. **Stock conflict:** open the same product in two tabs. Change a stock number in the first and save. Change it in the second and save: a red notice says "Someone else changed this stock since you opened it. Reload to see the latest.", and nothing is overwritten.
10. **Archive from the list:** tick a product's box, choose **Archive** under the table, press **Apply to selected**: a toast says "Products updated." and its status is Archived.
11. **Delete product** at the bottom of a product removes it.
12. Turn JavaScript off. The description is a plain box of HTML; "Change type" and "Upload" buttons appear next to the type select and the file input. Add a variant, change the type, upload an image and save: everything works, and what you typed survives each step.
13. Log in as a staff member with only **Products: view**: no New product, no checkboxes, and a product opens read-only (greyed fields, no Save or Delete). `/products/new` goes to "No access".
14. Narrow the window to 390px: Type, Category and Price columns are hidden; the variants table scrolls sideways inside its card.

## Endpoints added
None in this part. The admin uses the M3b API: `GET/POST /admin/products`, `GET/PUT/DELETE /admin/products/{id}`, `POST /admin/products/bulk-status`, `POST /admin/uploads`, plus `GET /admin/product-types[/{id}]`, `GET /admin/categories` and `GET /admin/collections` for the form's choices.

The only API change: `.Produces<T>()` on the product-type GET-by-id/POST/PUT, the product GET/POST/PUT, the collection GET/POST/PUT and products PUT, and the upload (which now returns a named `UploadResult(url)`, same JSON). `src/lib/schema.d.ts` is regenerated, and the hand-written product-type types from M2 are gone.

## Admin routes added
- `/products` (list, search, status filter, bulk status), `/products/new`, `/products/[id]` (edit; read-only without `products.manage`).
- Kit additions: `RichTextField`/`RichTextView` (`components/rich-text.tsx`); `ActionForm` sends the pressed submit button and takes `onData`; `money()` in `lib/utils.ts`; `FormPage` grids are `grid-cols-1` so a wide table can't widen the page. DESIGN.md describes the intent-button pattern.
- `next.config.ts`: Server Action bodies up to 12 MB (image uploads).

## Entities and migrations added
None in this part.

## Test counts
- API: 195 (`dotnet test backend`), unchanged by the `.Produces` metadata.
- UI: 59 (`pnpm --dir admin test:e2e`), all passing, nothing skipped. New in `e2e/products.spec.ts`: `create_product_with_type_attributes_variants_and_image`, `rich_text_bold_and_list_survive_save`, `changing_type_warns_before_dropping_values`, `stale_stock_edit_shows_conflict_message`, `tax_fields_required_message_when_gstin_store`, `archive_from_list`, `add_variant_and_change_type_without_javascript`, `staff_sees_products_read_only`. `delete_type_in_use_shows_reason` (product-types.spec.ts) is no longer `fixme`.

## Deviations from the plan (and why)
- **Images are `text[]` in the API, not jsonb** as the spec says. Accepted: a list of URLs needs nothing more. The first image is the main one; there is no reordering (remove and re-add to change the order).
- **Every editor control posts the form.** "Add variant", the row and image × buttons, the type select and the file input submit with an `intent`, and the Server Action re-renders the form with the posted values. With JavaScript the select and the file input submit on change; without it a "Change type" and an "Upload" button do. One code path, so the no-JS fallbacks can't drift.
- **A chosen file is uploaded on any submit**, Save included, so "choose a file, then Save" works without JavaScript.
- **The variants table edits name, SKU, price, compare-at price, stock and low-stock level** (spec 7.3 and the mock-up). Variant `options` and `trackInventory` are kept as they are (seeded or API-set) but have no field. An untracked variant's stock is read-only with a "Not tracked" note.
- **A duplicate SKU** (409 `duplicate`, field `sku`) is shown on the Variants card, because the API doesn't say which row.
- **Read-only view** for `products.view` staff: the editor in a disabled fieldset, the description rendered as HTML.
- **The list has a search box and a status filter**, which the mock-up doesn't show; bulk status is a select plus "Apply to selected" under the table.
- **The list's Stock column has no "low"/"out" label**: the list item has no thresholds or availability. The editor shows each variant's stock.
- **GST rates are listed in the admin (0, 5, 18, 40)**, mirroring the API's default `Tax:GstRates`; the API is the enforcer. A fork that changes `Tax__GstRates` must change `GST_RATES` in `products/draft.ts`.
- **Cache Components is off** (fix(m2), before this commit): with it, a form posted without JavaScript came back without its result, so none of the no-JS paths above could work.

## Known gaps
- The upload has no progress indicator; a large image takes a moment before its thumbnail appears.
- The link button uses the browser's `prompt()` for the address.
- `document.execCommand` drives the toolbar. It is deprecated but works in every current browser; swap in a small editor library if it ever stops.

## Notes for the next module
- **Demo products come only with the first boot's preset** (final review I-1; see the M2 handover). Deleting one, or wiping the dev catalog's types, doesn't bring them back on restart: drop the database (`docker compose down -v`) to get the demo data again.
- The side column's **Collections** card lists the store's collections as checkboxes and always posts `collectionIds` (the API's "exact set"); M4 adds the screens that create collections.
- Reuse the intent-button pattern (DESIGN.md) for any form that adds rows.
- e2e: `createProduct()` and `ownerApi()` in `e2e/helpers.ts` make test data through the API; `storeStatus()` calls the public store API.
