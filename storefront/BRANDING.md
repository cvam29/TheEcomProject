# Branding and filling a fork

A store fork changes how the storefront looks and what it says in two places, and leaves everything else alone, so pulls from the template stay clean:

1. **`src/brand/`**: colours, font and the fallback name.
2. **`src/content/`**: `store.ts` (everything the API has no field for) and the help pages in `help/`.

Component code names no store, product line, option value or attribute key. What the shop sells, its products, prices, stock, payment methods, GSTIN and the store's name all come from the API (`GET /store/settings` and the catalog), so they change in the admin or the backend's store settings, not here. The design behind all this is spec §7.2 and §7.7 (`docs/superpowers/specs/2026-11-29-storefront-design.md`); the API contract is `docs/STOREFRONT.md`.

## 1. `src/brand/`

**Colours: `src/brand/brand.css`.** Five tokens; `src/app/globals.css` derives everything else (rules, tints, hover) from them.

| Token | Used for | Default |
|---|---|---|
| `--chalk` | the page background | `#eef0eb` |
| `--paper` | surfaces: header, panels, cards, the label panel; text on ink | `#ffffff` |
| `--ink` | text, rules, buttons, the footer | `#161c52` |
| `--muted` | secondary text | `#565b7c` |
| `--haldi` | the saving tag, the cart count and the focus ring, nothing else | `#f5b700` |

Use 3- or 6-digit hex values. Then run `pnpm --dir storefront check:brand` (`test:e2e` runs it first). It prints each pair with its WCAG ratio and fails below 4.5:1: ink and muted on chalk and on paper, ink on haldi, paper on ink.

**Name and font: `src/brand/index.ts`.**
- `appName`: shown in place of the store name only when the API can't be reached. The real name is the API's `Store__Name`.
- `font`: any `next/font` font with `variable: "--font-brand"`. Headings and the wordmark are set at 75% width, so a variable font with a `wdth` axis looks best (the default is Anek Latin, which has one and has ₹). Without one, headings render at normal width.

There is no logo option: the wordmark is the store name in the brand font, heavy and condensed.

## 2. `src/content/`

**`store.ts`.** The template ships the supplements store's values as its demo. Replace every one before launch.

| Field | What it is | Supplements demo |
|---|---|---|
| `hero` | the home page's headline, sentence, and the attributes its label panel lists | "Read the label before you buy"; `servings`, `diet`, `expiry` |
| `shopBy` | the "Shop by …" links on the home page: one per option of this filterable attribute | `goal`, "Shop by goal" |
| `product` | the attributes in the line under a product's name, and the label panel's closing line | `brand`, `diet` |
| `words` | words for the whole catalogue: "All supplements", "Shop all supplements", "Search supplements" | |
| `tintOption`, `optionColours` | the variant option that tints product tiles, chips and cart and order lines, and the colour for each of its values. An unknown value, or a product without that option, is neutral grey | `Flavour`: Chocolate, Mango, Kesar pista… |
| `mark` | the attribute that carries a food mark, and the mark (`veg` or `nonveg`, the legal Indian marks) for each value | `diet`: Veg, Non-veg |
| `legal` | the footer's legal name, address and licence line, and the support email | FSSAI licence line |
| `bank` | the account shown on the order page while a bank transfer is due | |
| `help` | the help pages, in footer order: `slug` (the file name) and `title` (the footer link and the page heading) | four pages |

Attribute keys (`goal`, `diet`, `servings`…) are the keys of the store's product type, which the backend's preset seeds (`Seed__Preset`) and staff edit in the admin. Keep the two in step.

**Help pages: `src/content/help/<slug>.md`**, one per `help` entry: Delivery and returns, Contact us, Privacy, Terms. A slug not listed in `store.help` is the not-found page. They are written in a small part of Markdown:
- `## Heading` and `### Smaller heading` (the page's title is already the h1, so a `#` heading also becomes `##`);
- paragraphs (a blank line between them);
- lists, one `- item` per line;
- `**bold**`;
- `[links](/help/terms)` to a path on the site, `https://…`, `mailto:` or `tel:`. Other links show as plain text.

Anything else (HTML, tables, images, numbered lists) shows as typed. The demo pages are placeholders: have your own policies written, and use the support email from `store.legal`.

## Worked example: a kitchenware store

Say the fork sells cookware. Its product type has `material` and `capacity` attributes, `material` is filterable, and variants have a `Finish` option.

1. In `src/brand/brand.css`, a warmer page and a deep green ink:
   ```css
   --chalk: #f4f1ea;
   --ink: #1f3d2b;
   --muted: #56635a;
   --haldi: #e9a23b;
   ```
   `pnpm --dir storefront check:brand` passes. A lighter ink such as `#4f8a64` fails ("ink on chalk 3.61:1", "ink on haldi 1.88:1", "paper on ink 4.08:1"): darken it until every line passes.
2. In `src/content/store.ts`, tint tiles by finish and drop the food marks:
   ```ts
   tintOption: "Finish",
   optionColours: { "Stainless steel": "#a9adb1", Copper: "#b87333", "Matte black": "#2e2e2e", "Enamel red": "#b3322d" } as Record<string, string>,
   mark: { attribute: "", values: {} as Record<string, MarkKind> },
   ```
   An empty `attribute` matches no attribute, so no product shows a mark. A pan whose `Finish` is "Cast iron" (not in the map) gets the grey tile until you add it.
3. Still in `store.ts`: `shopBy: { attribute: "material", title: "Shop by material" }`, `hero.facts: ["material", "capacity"]`, `product.byline: ["material"]`, the `words` ("All cookware", "Shop all cookware", "Search cookware"), and a `legal.licence` line that applies to you (or `""`).
4. Rewrite the four pages in `src/content/help/`.

## Going live

- **Storefront env vars** (server only; none is `NEXT_PUBLIC_`): `API_URL` (the store API), `API_KEY` (its `Api__Key`). `SITE_URL` (the shop's public URL) is in `.env.local.example` but nothing reads it yet.
- **On the API**, point the email links at the shop's public URL: `Store__StorefrontUrl` (`https://shop.example`), `Email__CustomerConfirmUrl` (`https://shop.example/account/confirm`) and `Email__CustomerResetUrl` (`https://shop.example/account/reset`). `docs/STOREFRONT.md` ("Email links") has the details.
- **Images:** add the store's blob or CDN host to `images.remotePatterns` in `next.config.ts`, and drop the two local Azurite hosts. `dangerouslyAllowLocalIP` is on only outside production; a production build that still serves images from a local host (an e2e run against `next start`) needs `ALLOW_LOCAL_IMAGE_HOSTS=1`.
- **Behind your own proxy** (not Vercel): it must overwrite `X-Forwarded-For`, not append to it; the storefront trusts its first entry as the shopper's IP.
- `pnpm --dir storefront build` must pass. Deploying it (Vercel) is done per store, with the foundation's forking guide (milestone M9, `FORKING.md`, not written yet).
