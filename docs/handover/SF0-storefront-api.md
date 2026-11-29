# SF0: storefront fields on the store API and a richer supplements preset

Plan task SF0 (`docs/superpowers/plans/2026-11-29-storefront.md`), spec §8 items 3, 4 and 7 and §7.8 "Demo data". Backend only: no screens, so there is no `docs/screens/sf0` folder.

## Try it yourself
The preset only runs on a database with no product types, so **an existing dev database keeps its old three-product catalog**. To see the new one, recreate the dev stack's volume: `docker compose down -v`, then `docker compose up -d --build` (this also applies the `OrderLineSnapshot` migration). Every call needs `-H "X-Api-Key: dev-key"`.

1. `curl -s -H "X-Api-Key: dev-key" "http://localhost:8080/store/products?pageSize=50"`: 8 products, each with `variantCount` (Whey Protein Isolate 5). BCAA Recovery reads `"availability":"OutOfStock"`.
2. `curl -s -H "X-Api-Key: dev-key" http://localhost:8080/store/collections`: `[{"name":"Bestsellers","slug":"bestsellers",…}]`. `…/store/products?collection=bestsellers` lists Whey Protein Isolate, Creatine Monohydrate, Daily Multivitamin, Pre-Workout Energy, in that order.
3. `curl -s -H "X-Api-Key: dev-key" http://localhost:8080/store/products/whey-protein-isolate`: 5 variants with `Size` and `Flavour` options. "2 kg Mango" is `OutOfStock`, "1 kg Kesar pista" is `Low`.
4. Make a guest cart and add Daily Multivitamin (steps 1 to 3 of `docs/handover/M7.5-carts.md`). The line now has `"options":{"Pack":"60 tablets"}`.
5. Check the cart out, then open `/store/orders/{number}?token=…`. The line has `"productSlug":"daily-multivitamin","image":null,"options":{"Pack":"60 tablets"}`. Rename the product or change its options in the admin, and the order line stays the same.
6. `GET /store/settings` on the dev stack now says `"flatShipping":79,"freeShippingOver":999`.

This was run against the branch's own stack (`docker compose -p ecom-sf … up`, API on :28080, key `e2e-key`) on 2026-11-29; the examples in `docs/STOREFRONT.md` are its responses.

## Endpoints added
None. Fields added (all additive; nothing renamed or removed):
- `GET /store/products` items: `variantCount`. The route now also declares `.Produces<Paged<StoreProductItem>>()`, so `StoreProductItem` appears in `/openapi/v1.json`.
- Cart view lines (`/store/carts/{id}…` and `/store/me/cart…`, all through `CartEndpoints.ViewAsync`): `options`, the variant's options; `{}` on a `not_found` line.
- Order detail lines (`GET /store/orders/{number}?token=`, `GET /store/me/orders/{number}`, the cancel responses, and the admin order detail, which reuses `StoreOrderEndpoints.Detail`): `productSlug`, `image`, `options`. These are snapshots taken in `PlaceAsync` when the order is placed.
- `/store/checkout/quote` is unchanged: `QuotedLine` and `Quote` got no new fields.

Preset format: an optional top-level `collections: [{name, slug, description?, products: [productSlug]}]`. Each collection whose slug is missing is added Active, with its products in the listed order (`SortOrder` 0, 1, …). A slug with no product is skipped with a warning, and an existing collection slug is left alone.

## Admin routes added
None. `admin/src/lib/schema.d.ts` was regenerated from :28080.

## Entities and migrations added
- Migration `OrderLineSnapshot` (`20261129085734_OrderLineSnapshot`), on `OrderLines`:
  - `ProductSlug character varying(200) NOT NULL DEFAULT ''`
  - `Image character varying(2000) NULL`
  - `Options jsonb NOT NULL DEFAULT '{}'::jsonb` (hand-edited: EF scaffolds `defaultValue: ""`, which is not valid jsonb and fails the ALTER)
  - Down drops the three columns. Existing order rows get `""`, `null` and `{}`.
- `OrderLine` gains `ProductSlug`, `Image` and `Options` (mapped through the shared `Json` value converter in `AppDbContext.Products.cs`).

## Test counts
- API: 424 (`dotnet test backend`), 417 before. 7 new:
  - `StorefrontFieldsTests` (4): `StoreProducts_ListItem_HasVariantCount`, `Cart_Line_HasVariantOptions`, `StoreOrder_Line_SnapshotsSlugImageOptions`, `StoreOrder_OldLine_WithoutSnapshot_ReturnsEmptyDefaults`.
  - `PresetTests` (3): `Preset_Supplements_SeedsBestsellersCollection_InOrder`, `Preset_Supplements_VariantsHaveOptions_AndOneIsOutOfStock`, `Preset_Collections_RunTwice_NoDuplicates`.
  - `Preset_Supplements_SeedsDemoProducts` now expects at least 8 products instead of 3.
- UI: skipped this run (`pnpm --dir admin test:e2e`). It is hard-wired to compose project `ecom-e2e`, which another session is using. `pnpm --dir admin exec tsc --noEmit` (after `next typegen`) and `pnpm --dir admin lint` pass.

## Deviations from the plan (and why)
- **No wait for M8.7:** built now on `sf/storefront`; M8.7 isn't on this branch, so nothing here has an Emails parameter.
- **Cart `not_found` test:** a `not_found` line can't be made through the API (`CartLine → ProductVariant` cascades, so deleting the variant deletes the line). `Cart_Line_HasVariantOptions` instead sets the product to Draft and checks the `inactive` line still has its options. The `not_found` branch still returns `{}`.
- **`Priced` parallel arrays:** the slug, first image and variant options reach the order line through `Slugs`, `Images` and `Options` on the internal `Priced` record (next to `HsnCodes` and `Rates`), so the quote response is unchanged. This touched `Features/Orders/Checkout.cs`, which the plan didn't list.
- **Model config** for the new columns is in `Data/AppDbContext.Orders.cs`, which the plan didn't list.
- **`.Produces<Paged<StoreProductItem>>()` on `/store/products`:** without it the listing has no schema in OpenAPI, so `variantCount` couldn't appear there or in `schema.d.ts`.
- **`schema.d.ts` diff is bigger than SF0:** the committed file predated M7.5 (no cart routes, `CartView`, `CreatedCart`, `PlacedOrder` etc.), so regenerating also adds those. Nothing was removed (every path and schema of the old file is still there; some moved).
- **Brand "Demo Labs":** where the mock-up says the placeholder store name as the brand, the preset uses "Demo Labs".
- **Category names in sentence case** ("Whey protein", "Plant protein", "Pre and post workout"), as in the mock-up; slugs unchanged.
- **e2e shipping override:** `docker-compose.e2e.yml` layers over `docker-compose.yml`, so it sets `Store__FlatShipping` and `Store__FreeShippingOver` back to `"0"` to keep the e2e stack matching `ApiFactory.Defaults`.

## Known gaps
- An existing dev database keeps the old catalog (the preset is first-boot only). Use `docker compose down -v`.
- Products in the preset have no images (the mock-up draws tubs).
- Order lines placed before SF0 have no slug, image or options; a storefront shows them without a link or thumbnail.

## Notes for the next module
- SF1 can use `variantCount`, the `Bestsellers` collection and the 8 products with `Size`/`Flavour`/`Pack` options. SKUs: `WPI-1KG-CHOC|MANGO|KP`, `WPI-2KG-CHOC|MANGO`, `WPC-1KG-VAN|CHOC`, `PP-1KG-COFFEE|CHOC`, `CRE-250`, `MV-60`, `FO-90`, `PRE-250-CITRUS|BERRY`, `BCAA-300-MANGO`.
- Low and out-of-stock variants to test against: "1 kg Kesar pista" (stock 5, Low), "250 g Citrus" (stock 5, Low), "2 kg Mango" and BCAA Recovery (stock 0).
- The dev stack (`docker compose up`) now charges ₹79 shipping under ₹999; the e2e stack and the tests still ship free.
