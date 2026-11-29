# M5: public catalog API

The read-only catalog a storefront builds on: categories, collections, filterable attributes, product listings and product pages. The API is `task-M5b` (commit 3ac79a9); this part adds the admin e2e that proves the admin and the store API agree, and this guide for storefront builders.

## Try it yourself
`docker compose up -d --build` (the API needs the `CatalogSearch` migration, which enables `pg_trgm`). The dev stack seeds the supplements preset. Every store call needs the key: `-H "X-Api-Key: <Api__Key from your compose file>"` (below, `$KEY`; the dev compose uses `dev-key`).

1. `curl -H "X-Api-Key: $KEY" localhost:8080/store/categories`: the active category tree (Protein with Whey Protein and Plant Protein under it, Vitamins, Pre and Post Workout).
2. `curl -H "X-Api-Key: $KEY" "localhost:8080/store/products?sort=price_asc"`: the Active demo products, cheapest first, each with `priceFrom`, `availability` and public attributes.
3. `curl -H "X-Api-Key: $KEY" "localhost:8080/store/products?category=protein"`: includes products in Whey Protein (descendants count).
4. `curl -H "X-Api-Key: $KEY" "localhost:8080/store/attributes?productType=Supplement"`: the filters a listing can offer (Brand, Goal, Diet).
5. `curl -H "X-Api-Key: $KEY" "localhost:8080/store/products?attr[goal]=Energy&attr[goal]=Recovery"`: products whose Goal is either (repeated key = OR).
6. `curl -H "X-Api-Key: $KEY" localhost:8080/store/products/whey-protein-isolate`: the product page payload, description as sanitised HTML, variants with availability (no stock counts, no SKUs).
7. In the admin (http://localhost:3001), archive Whey Protein Isolate (tick it, **Archive**, **Apply to selected**). Step 6 now returns 404 and step 2 no longer lists it. Make it active again and it is back.
8. Create a collection "Best sellers" in the admin with two products, then `curl -H "X-Api-Key: $KEY" "localhost:8080/store/products?collection=best-sellers"`: they come back in the collection's order.
9. Without the key: `curl -i localhost:8080/store/products` is 401.

## For storefront builders
Call the API only from your storefront's server (Server Components, Route Handlers, Server Actions), never from the browser. Send `X-Api-Key` on every request and `X-Client-IP` with the shopper's IP (the rate limit is per client IP). Generate types from `/openapi/v1.json` (`openapi-typescript` + `openapi-fetch`). JSON is camelCase; enums are strings. Errors are ProblemDetails; a validation 400 has `errors: { field: [message] }`.

### `GET /store/categories`
`[{id, name, slug, description, imageUrl, children[]}]`: active categories as a tree, ordered by sort order then name. A child of an inactive parent is left out with it.

### `GET /store/collections`
`[{name, slug, description, imageUrl}]`: active collections, by name. List a collection's products with `/store/products?collection=<slug>`.

### `GET /store/attributes?productType={name}`
`[{key, label, kind, options[]}]`: the public, filterable attributes, to build listing filters from. `kind` is `Text | Number | Select | Bool`; `options` is `[]` except for Select.
- With `productType` (a type name, case-insensitive): that type's attributes. An unknown name is 404.
- Without it: all types merged by key. The first label wins (types by name, attributes in order), Select options are unioned, a key whose kind differs between types is left out, and a key that any type marks private is left out.
- Pass `productType` on a single-type listing so the filters match it exactly.

### `GET /store/products`
Query: `category`, `collection`, `productType`, `q`, `minPrice`, `maxPrice`, `sort`, `page`, `pageSize`, `attr[key]=value`.
Returns `{items, total, page, pageSize}`; an item is `{id, slug, name, image (first image or null), priceFrom, compareAtPrice (of the cheapest variant or null), availability, attributes{}}`.
- **Active products only.** Draft and Archived never appear.
- `category`: a slug; includes its active descendants. Unknown or inactive gives an empty page.
- `collection`: a slug of an active collection. With no `sort`, items come in the collection's order.
- `productType`: a type name (case-insensitive). Unknown gives an empty page.
- `q`: case-insensitive "contains" on the name (`%` and `_` are literal).
- `minPrice` / `maxPrice`: inclusive, on `priceFrom`.
- `sort`: `newest` (default) | `price_asc` | `price_desc` | `name`. Anything else is 400 (`sort`).
- `page` starts at 1; `pageSize` defaults to 20, at most 100.
- `availability`: `InStock` if any variant is in stock, else `Low` if any is low, else `OutOfStock`. Raw stock is never exposed.
- `attributes`: public keys only.

**Attribute filters** (`attr[key]=value`):
- Select, Text and Bool match exactly and case-sensitively: send option values exactly as `/store/attributes` returns them. Bool takes `true` or `false`.
- Number takes an exact value or a range `a..b`, inclusive, either end optional (`10..`, `..50`).
- Repeat a key to OR its values (`attr[diet]=Veg&attr[diet]=Vegan`); different keys AND.
- A key that isn't public and filterable, a malformed number or range, or an empty value is 400 (field `attr`).

### `GET /store/products/{slug}`
`{id, slug, name, description, images[], productType, category{name, slug}, attributes[{key, label, value}], variants[{id, name, options, price, compareAtPrice, availability}]}`. 404 unless the product is Active.
- `description` is HTML the API has already sanitised (`p, br, strong, b, em, i, h3, ul, ol, li, a[href]` with http, https or mailto links). Render it as HTML.
- `attributes`: public ones the product has, in the type's order, with labels.
- Variants carry no SKU or stock; use `availability`.

### Rate limit
`/store/*` and `/auth/*` share a fixed window of `RateLimit:PermitLimit` requests (default 120) per minute per client IP (`X-Client-IP`, trusted only with a valid key). Over it: 429 with `Retry-After`. Requests without a key get 401 and don't count.

### Caching
Catalog pages can use time-based revalidation (for example 60 seconds). An archive in the admin shows in the store API at once; your cache decides when shoppers see it.

## Endpoints added
None in this part (the API is M5b's: `/store/categories`, `/store/collections`, `/store/attributes`, `/store/products`, `/store/products/{slug}`, and the rate limiter).

## Admin routes added
None.

## Entities and migrations added
None in this part. (M5b added `CatalogSearch`: `pg_trgm`, a trigram index on product names and the `attr_num` SQL function.)

## Test counts
- API: 195 (`dotnet test backend`), unchanged.
- UI: 63 (`pnpm --dir admin test:e2e`), all passing. New: `e2e/catalog-visibility.spec.ts` → `archiving_in_admin_hides_from_store_api` (creates an Active product in the admin, gets 200 from `/store/products/{slug}` with the e2e stack's key, archives it from the list, gets 404).

## Deviations from the plan (and why)
- The test passed on its first run, because the admin screens (M3) and the store API (M5b) were both done before it was written. To show it can fail, the list's bulk action was temporarily made to set Active instead of the chosen status: the test failed (`Expected: 404, Received: 200`), and passed again once reverted.

## Known gaps
- **Azure:** `pg_trgm` must be allow-listed in the Postgres Flexible Server's `azure.extensions` parameter before the migration runs in production.
- Filter values are case-sensitive; a storefront that lower-cases option values will match nothing.
- `docs/STOREFRONT.md` (spec 7.4) is not written yet; this guide covers the catalog part of it.

## Notes for the next module
- Checkout (`/store/checkout/quote`) and orders come next; they reprice from these variants, so the admin's price and stock edits apply at once.
