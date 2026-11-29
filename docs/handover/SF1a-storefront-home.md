# SF1a: storefront foundation and home page

Plan task SF1 "Browse" (`docs/superpowers/plans/2026-11-29-storefront.md`), first half: the `/storefront` app, its API client and catalog cache, brand tokens, store content, the root layout with header and footer, the home page, not-found and error pages, and the shared components later slices use. The listing (`/products`) and product page (`/products/[slug]`) are SF1b; links to them 404 until then.

## Try it yourself
1. `docker compose up -d --build` (dev stack, API :8080, key `dev-key`; a database from before SF0 keeps the old three-product catalog, see `docs/handover/SF0-storefront-api.md`).
2. `cp storefront/.env.local.example storefront/.env.local`, `pnpm --dir storefront install`, `pnpm --dir storefront dev`, open http://localhost:3000.
3. Home: hero "Read the label before you buy" with Whey Protein Isolate on a chocolate tile and its label panel (Servings 30, Diet Veg with the veg mark, Expiry 08/2028), "Shop by goal" links, Bestsellers (4 cards, neutral grey tiles, "From ₹3,499 ₹3,999 Save ₹500" on the first), Categories, the delivery and payment facts, the footer's legal lines and GSTIN.
4. At 390 wide the categories sit behind the **Menu** `<details>`; with JavaScript off everything still shows and Menu still opens.
5. Click the wordmark from any other page (e.g. http://localhost:3000/missing): the blocks fade and rise, the tub settles and the label slides in with its rule drawn. A direct load does not animate (nothing blinks out to animate in), and nothing animates under reduced motion.
6. http://localhost:3000/products/anything is the store's "We can't find that page" (404).

Screens (`docs/screens/sf1a/`): `home-390.png`, `home-1440.png`, `not-found-390.png` from the Obscura browser, which draws with a fallback font (no web fonts), and `home-390-chromium.png`, `home-1440-chromium.png` from Chromium with Anek Latin loaded, which is what a shopper sees.

## Endpoints added
None (no backend change).

## Storefront routes added
- `/` home; root `not-found.tsx` (also what `/products/[slug]` gives until SF1b) and `error.tsx`.

## Files
- Config: `package.json` (admin's versions; no shadcn, `@base-ui`, cva, clsx, tailwind-merge or tw-animate-css; adds `server-only`), `next.config.ts` (`NEXT_DIST_DIR`, Tailwind loader, `images.remotePatterns` for the Azurite blob hosts :10000 and :30000), `tsconfig.json` (adds `allowImportingTsExtensions` for the unit tests), `eslint.config.mjs`, `.env.local.example`, `playwright.config.ts`.
- `src/brand/brand.css` (`--chalk --paper --ink --muted --haldi`), `src/brand/index.ts` (Anek Latin through `next/font` with the `wdth` axis, `appName` fallback); `scripts/check-brand.mjs` (six pairs at 4.5:1).
- `src/content/store.ts`: hero copy and the hero label's attribute keys, the "Shop by" attribute, catalogue words, `tintOption`/`optionColours`/`tintFor`, `mark`/`markFor`, `legal`, `bank`, `help`.
- `src/lib/api.ts` (`api(ip?)`, `clientIp()`, `ApiError`, `failureView`), `catalog.ts` (`getSettings`, `getCategories`, `getCollections`, `getAttributes`, `getProducts`, `getProduct`; `unstable_cache` keyed on name and arguments, 60s, IP read outside the cache scope), `variants.ts`, `money.ts`, `schema.d.ts` (copied from `admin/src/lib/schema.d.ts`, generated from the SF0 API).
- Components: `header`, `footer`, `product-card`, `product-image` (photo through `next/image`, or the drawn tub), `label-panel`, `price`, `mark`, `action-form`, `submit-button`, `field`, `notice`, `failure`; motion: `page-enter` (`PageEnter`, `useArrival`), `hero-moment`, `count-to`.

## Test counts
- Unit: 6 (`pnpm --dir storefront test:unit`).
- UI: 11 runs of the 8 tests in `e2e/browse.spec.ts` (`pnpm --dir storefront test:e2e`; 5 are skipped by project: `shopper_ip_is_forwarded`, `no_api_key_in_client_bundles`, `no_sideways_scroll_and_44px_targets` and `home_works_with_javascript_off` run on phone, `home_without_collections_shows_newest_products` on desktop).
- API: unchanged.

## Deviations from the plan (and why)
- **Own e2e stack:** compose project `ecom-sf-e2e` (`storefront/e2e/compose.ports.yml`: API :28080, Azurite :30000, Mailpit :31025/:38025, shipping 79 over 999), not the shared `ecom-e2e` on :18080, so it never clashes with the admin suite or the dev stack.
- **`workers: 1`, phone project first**, and the webServer probes `/favicon.ico`: the first test must make the build's first catalog calls (the 60s cache would answer them otherwise), and the last test deactivates Bestsellers. The webServer also deletes `.next-e2e` first, because `next start` keeps the catalog cache on disk.
- **`test:unit` runs with `--conditions=react-server`**, so `import "server-only"` resolves to its empty module under plain Node. `api.ts` imports `next/headers` on use for the same reason (Node's ESM can't resolve `next/headers` without `.js`).
- **`getStates()` not added:** its first caller is the cart (SF2).
- **Hero label rows** come from `store.hero.facts` (`servings`, `diet`, `expiry`), so component code names no attribute key; their labels are the API's ("Expiry", where the mock-up said "Best before").
- **Cards** show the food mark with its word but not "N servings" (an attribute key) and keep a neutral tile (a listing item has no options). The tub's small printed veg square from the mock-up is left off.
- **Motion on hydration:** PageEnter and HeroMoment run on client-side navigations only, as the admin's FadeIn does; a direct load shows the final state without a blink.
- **Touch targets:** every link, button, summary and select is at least 44×44 (links are `inline-flex` by default), which makes the footer and category links taller than in the mock-up.
- **Header cart count** left out (SF2); Sign in, Cart and the footer help links point at routes that arrive in SF2, SF4 and SF5.
- **No `Store__StorefrontUrl`** in compose (the option arrives with M8.7).

## Known gaps
- `/products`, `/products/[slug]`, `/cart`, `/login`, `/help/*` 404 until their slices.
- While a cached catalog entry is being revalidated, one page can mix fresh and stale answers (e.g. the footer's collections updated before the home section); it settles on the next request.
- `next/image` optimisation of Azurite URLs relies on `dangerouslyAllowLocalIP` (limited to the remotePatterns hosts); a fork with a public blob host should drop it.
- `.gitignore` ignores `.env*` except `.env.local.example`, as in the admin.

## Notes for the next module (SF1b)
- `getProducts(q)` sends `pageSize` 24 and `attr[key]` for `q.attrs`; leave `sort` out with `collection`. `parseProductQuery` is still to write.
- `resolveVariant(variants, selection, changed)` and `optionGroups` are ready for the picker; `tintFor(variant.options)` colours the gallery tile.
- `LabelPanel({ attributes, foot })` renders any attribute list; the product page passes all of them.
- Page blocks go as direct children of `<PageEnter className="wrap stack">`; the e2e reduced-motion check reads `main [data-page] > *`.
- Catalog getters throw `ApiError` (or a fetch `TypeError`); catch, `unstable_rethrow(e)`, then render `<Failure view={failureView(e)} retry=… />`.
