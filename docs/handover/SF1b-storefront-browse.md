# SF1b: storefront listing and product page

Plan task SF1 "Browse" (`docs/superpowers/plans/2026-11-29-storefront.md`), second half: `/products` (filters, sort, price range, chips, paging, empty state) and `/products/[slug]` (variant picker in the URL, price, availability, buy row, delivery terms, description, label panel, "More in"). Built on SF1a (`docs/handover/SF1a-storefront-home.md`); no backend change.

## Try it yourself
1. Start the dev stack and storefront as in SF1a ("Try it yourself" steps 1 and 2), then open http://localhost:3000/products.
2. **Listing:** "All supplements, 8 products". On a phone, "Filter and sort" opens the form. On a wide screen it sits in a 230px sidebar and the summary is hidden, with or without JavaScript.
3. Tick **Muscle gain**: the page reloads by itself to `?…goal=Muscle+gain`, shows "4 products", a chip "Muscle gain ×", and "Filter and sort (1)" on a phone. Click the chip to remove the filter (the box unticks). Category links go to `?category=…` and are underlined when current. Sort and the price boxes work too: the price boxes wait for Enter or "Apply filters" and add "From ₹800" / "Up to ₹900" chips.
4. Search "zinc" in the header: "Results for “zinc”", "0 products", and "Nothing matches these filters" with a link back.
5. Junk in the URL (`/products?nope=1`, `?brand=x&goal=&sort=bogus&minPrice=abc&page=-3`) is ignored and the page still answers 200.
6. **Product:** open Whey Protein Isolate. It opens on 1 kg Chocolate: ₹3,499 with ₹3,999 struck through and "Save ₹500", a chocolate tile. Click **Mango**: the URL becomes `?Size=1+kg&Flavour=Mango` and the tile and tub blend to mango over 0.3s. Click **2 kg** and the price counts to ₹6,499. On 2 kg the Mango option is struck through (out of stock), and choosing it disables the button, which then reads "Out of stock". Kesar pista reads "Only a few left".
7. Below: the delivery, cash-on-delivery and GST lines, "About this product" (HTML description), the label panel (Brand, Goal, Diet with the veg mark, Servings, Expiry, then "Check the pack for the full ingredient list"), and "More in Whey protein".
8. On a phone the quantity and Add to cart row sticks to the bottom of the screen until you scroll down to where it sits. The stepper and Add to cart don't do anything yet: that is SF2. Submitting the form just reloads the same variant.
9. With JavaScript off, everything above still works: "Apply filters" submits the form, and options are plain links.

Screens (`docs/screens/sf1b/`): `listing`, `listing-filtered`, `listing-empty`, `product`, `product-out-of-stock` at `-390` and `-1440`, taken in Obscura (fallback font, no web fonts; its phone product shot draws the sticky buy row over the price). `listing-filtered-*-chromium.png` and `product-*-chromium.png` come from Chromium with Anek Latin, so they show the real look. The phone product shots are one screen tall, so the sticky buy row shows where a shopper sees it.

## Endpoints added
None (no backend change). Uses `/store/attributes`, `/store/categories`, `/store/collections`, `/store/products` (filters, `attr[key]`), `/store/products/{slug}` and `/store/settings`.

## Storefront routes added
- `/products`: listing (`src/app/products/page.tsx`).
- `/products/[slug]`: product page (`src/app/products/[slug]/page.tsx`). An unknown slug calls `notFound()` (404, the root `not-found.tsx`).

## Files
- New: `src/app/products/page.tsx`, `src/app/products/[slug]/page.tsx`, `src/components/filter-form.tsx` (client: `next/form` GET form that submits itself when a box or the sort changes), `src/components/motion/tint.tsx` (`Tint`: `data-tint` and `--c`, blended in a layout effect).
- Changed: `src/lib/catalog.ts` (`parseProductQuery`, `SORTS`), `src/content/store.ts` (`store.product.byline`, `store.product.labelFoot`), `src/components/price.tsx` (`count`), `src/components/product-image.tsx` (`tint` optional; without it the tub inherits `--c`), `src/components/motion/count-to.tsx` (layout effect; writes the old figure before animating, as the mock-up's `move()`), `src/app/globals.css` (listing, filters, chips, check, ico, product page, gallery, options, qty, buy, terms, prose).

## Test counts
- Unit: 6 (unchanged; `pnpm --dir storefront test:unit`).
- UI: 28 runs of the 17 tests in `e2e/browse.spec.ts` (`pnpm --dir storefront test:e2e`, 6 skipped by project). New: `listing_filters_by_attribute_and_category_through_the_url`, `listing_price_and_sort_params_reach_the_api`, `listing_search_no_results_shows_the_empty_state`, `listing_unknown_filter_key_is_ignored_not_an_error`, `product_option_links_change_url_price_and_image_tint`, `product_out_of_stock_variant_disables_add_to_cart`, `product_label_panel_lists_public_attributes_only`, `product_without_variants_or_images_renders`, `browse_works_with_javascript_off` (phone). `no_sideways_scroll_and_44px_targets` now also covers `/products` and `/products/whey-protein-isolate`, with checkboxes measured by their label. `reduced_motion_shows_the_final_state_at_once` now also covers the listing, the product page and an option change.
- API: unchanged.

## Deviations from the plan (and why)
- **`.gallery` is the `Tint` div** (the brief check's correction): it carries `data-tint` and `--c`, as in the mock-up. `ProductImage` inside it has no class and no tint, and `.gallery > .pimg { display: contents }` puts the tub straight into the tile's grid.
- **The filter form follows the URL:** chips, "Clear all", category links and Back change the URL without going through the form. `FilterForm` resets the form when the search params change. React updates an input's default but never a select's, so the select also reads `data-value`. Without this, a box could stay ticked after its chip was removed (the e2e checks it).
- **The select is rendered by the page, not FilterForm:** `SORTS` lives in server-only `lib/catalog.ts`, so the page renders all the fields and passes them to `FilterForm` as children.
- **Plan corrections from the brief, followed as written:** option links use `aria-current` instead of the mock-up's `aria-pressed`. "Clear all" keeps `category`, `collection` and `q`. "Showing a to b of total" shows whenever there are results, and Previous/Next appear only past 24. The delivery term is one line, "Delivery ₹79, free on orders over ₹999" (or "Delivery ₹79 on every order" / "Free delivery on every order"). The mock-up's 36px desktop `.check` is dropped, so checkbox rows are 44px. The sub-category indent is 16px rather than 14px (multiples of 4).
- **Test products:** the API refuses a product with no variants, so `product_without_variants_or_images_renders` makes a one-variant product (`Flavour: Plain`, no images, no diet). The page still handles zero variants (no price or picker, "Out of stock", button disabled), but no e2e test covers it.
- **Page stays mounted across option links:** confirmed. The e2e marks the gallery element, clicks an option, and finds the same element, so `Tint` and `CountTo` animate and `PageEnter` doesn't replay.

## Known gaps
- With JavaScript on, a submitted form puts empty `minPrice=&maxPrice=` and `sort=newest` in the URL (as a native GET form would). The server ignores the empty values. On a collection listing, "Apply filters" sends `sort=newest`, which replaces the collection's own order (accepted in the brief).
- A page number past the last page shows the "Nothing matches these filters" notice.
- Only the first product image shows; there is no thumbnail strip and no `sizes` tuned for the gallery (out of scope).
- Products made by the e2e tests stay in the e2e database until teardown (`down -v`).

## Notes for the next module (SF2)
- The buy row is `form.buy` in `src/app/products/[slug]/page.tsx`: the `.qty` group (type=button, no behaviour yet), hidden inputs repeating the chosen variant's options, and a submit button. Give it the Server Action, a variant id input, a working stepper (a client component under `src/components/`) and the `?added=1` notice.
- `Price` takes `count` for figures that change in place. `CountTo` now writes the old figure first in a layout effect, so cart totals can reuse it.
