# Headless Ecom Foundation: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the reusable headless commerce engine: a .NET 10 API, its Next.js admin panel, and its infrastructure. Each module is a vertical slice built by one subagent, tested through the API and the UI, and finished with a written handover. The user tries each module in the browser before the next one starts.

**Architecture:**
- **Backend:** one ASP.NET Core Minimal API project (`backend/Ecom.Api`) with feature folders and EF Core on PostgreSQL. Auth uses ASP.NET Core Identity, with permissions stored as role claims.
- **Admin:** a Next.js 16 app (`admin/`) that calls the API only from its server, using types generated from the OpenAPI doc. Its look follows the mock-up `docs/mockups/admin-redesign.html`.
- **Module shape:** API endpoints + admin screens + API tests + Playwright tests + handover.

**Tech Stack:**
- **API:** .NET 10, ASP.NET Core Minimal APIs, EF Core 10 + Npgsql, ASP.NET Core Identity, Azure.Storage.Blobs, QuestPDF, QRCoder, MailKit, an HTML sanitiser (builder's choice, e.g. HtmlSanitizer).
- **API tests:** xUnit, Microsoft.AspNetCore.Mvc.Testing, Testcontainers (PostgreSql, Azurite), UglyToad.PdfPig (PDF text checks).
- **Admin:** Next.js 16, TypeScript, pnpm, Tailwind, shadcn/ui, lucide-react, Framer Motion, openapi-typescript + openapi-fetch.
- **UI tests:** Playwright Test, against an isolated e2e compose stack.
- **Infra:** Docker Compose (Postgres, Azurite, Mailpit), Bicep, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-28-ecom-foundation-design.md`, revised twice on 2026-11-28. Executors read the spec sections their module cites. The spec wins over this plan when they disagree.

**Visual reference:** `docs/mockups/admin-redesign.html`. Open it in a browser and navigate by hash: `#products/edit`, `#orders/edit/payments` and so on. Every admin screen in this plan matches its mock-up screen except where the spec says otherwise (e.g. no rounding row on the invoice, no CDN scripts).

**Out of scope for this plan:** the storefront (now `/storefront` in this repo, with its own plan: `docs/superpowers/plans/2026-11-29-storefront.md`), store forks, payment provider.

## Status

| Task | State | Handover |
|---|---|---|
| M0 Skeleton | ✅ done (tag `m0`) | `docs/handover/M0-skeleton.md` |
| M1 Auth + RBAC | ✅ done (tags `m1`, `m1.1`) | `docs/handover/M1-auth-rbac.md` |
| M1.2 Design system v1 (navy shell) | ✅ done (tag `m1.2`); superseded by M1.4 | `docs/handover/M1.2-design-system.md` |
| M1.3 onwards | to do | — |

**Plan revised after the whole-progress review (2026-11-28):**
- the new M1.3 (hardening + isolated e2e stack) comes before the redesign, now M1.4;
- the money, GST, numbering, email-link and concurrency fixes from spec revision 3 are folded into M7–M8.7.

## Global Constraints

- **Versions and tooling:** .NET `net10.0`, Next.js 16.x, Node 24 LTS or later, PostgreSQL 17, pnpm. Microsoft and EF packages are pinned to 10.0.x (NuGet defaults to 11 previews).
- **Structure:** one API project. No MediatR, no repository layer, no Clean Architecture projects, no `if (vertical == …)` in foundation code.
- **IDs:** `Guid.CreateVersion7()`. Identity uses `IdentityUser<Guid>` / `IdentityRole<Guid>`.
- **Money:**
  - `decimal` mapped to `numeric(12,2)`, one currency per store, prices include GST.
  - Rounding is always `Math.Round(x, 2, MidpointRounding.AwayFromZero)`.
- **API key:** every route except `/health` needs `X-Api-Key` == config `Api:Key`, otherwise **401**.
- **Client IP:** `X-Client-IP` is trusted only on key-authenticated requests.
- **Admin routes:** `/admin/*` requires an authenticated user with `IsStaff` and the endpoint's permission. Unauthenticated gets **401**; forbidden gets **403**.
- **Errors:** ProblemDetails. Validation failures return **400**. Business-rule conflicts return **409** with a `code` extension:
  - `out_of_stock`, `invalid_transition`, `discount_invalid`, `concurrency`;
  - `in_use`, `money_held`, `over_refund`, `over_return`, `over_balance`;
  - `duplicate` (with a `field` extension; Postgres 23505 is mapped by one shared handler).
  
  The M1 codes `role_exists` and `email_taken` stay.
- **Permissions:** `x.manage` includes `x.view`. Cross-area reads use the `AnyOf(...)` policy helper (M1.3).
- **Pagination:** `page` (1-based, default 1), `pageSize` (default 20, max 100), returning `Paged<T>`.
- **Admin calls:** the admin never calls the API from the browser. API key and tokens stay on the Next.js server, and tokens live in httpOnly cookies.
- **Forms work without JavaScript:** they use `ActionForm`, which keeps progressive enhancement. Content never depends on JS to become visible: no `opacity: 0` in server HTML.
- **No CDN scripts** in the admin.
- **Demo users:** `Seed:DemoUsers=true` exists only in dev and the e2e stack; it defaults to `false`.
- **Permissions** (spec §7.2 table):
  - collections, stock and uploads come under `products.*`;
  - product types, attributes and email templates under `settings.manage`;
  - payments, refunds and returns under `orders.manage`.

## Review Focus

These are inputs the spec implies but no feature list states. Each has a pinned test in the module that owns it.

1. **Two shoppers order the last unit (car, stock 1) at the same moment:** exactly one order succeeds, the other gets 409 `out_of_stock`/`concurrency`, and stock ends at 0. → M7 `PlaceOrder_LastUnit_Concurrent_OneWins`
2. **A refund or return on a fully paid order:** a refund never creates a balance due or a UPI link asking for money again. Cancelling an order that still holds money is refused unless a refund is recorded with it. → M8 `Refund_DoesNotCreateBalanceDue`, `Cancel_WithMoneyHeld_409_money_held`, `CancelWithRefund_RefundsAndRestocks`
3. **A filter with a wrong kind, an unknown key or a private attribute** (`attr[year]=abc`, `attr[nope]=x`, `attr[vin]=…`): returns 400, never 500, and never leaks private attributes. → M5 `Products_BadAttrFilter_400`, `Products_PrivateAttr_NotFilterable_NotReturned`
4. **GST paisa drift:** for any mix of lines, discount and shipping, line taxable + tax sums exactly to the order total, and a credit note for a partial return never exceeds the invoiced tax per line. → M7 `PlaceOrder_DiscountSpreadAcrossLines_TotalsReconcile`, M8.6 `CreditNote_PartialReturns_NeverExceedInvoicedLine`
5. **Discounts and invoice numbers under concurrency:** `UsedCount` never exceeds `MaxUses`, and 20 parallel shipments get 20 unique, contiguous invoice numbers. → M7 `PlaceOrder_DiscountAtMaxUses_Concurrent`, M8.5 `Numbering_Concurrent_20Parallel_UniqueAndContiguous`

---

## Module protocol (applies to every module)

- **Read first:**
  - `docs/handover/` (all previous handovers);
  - the spec sections the module cites;
  - the module below;
  - the mock-up screens it names;
  - `admin/DESIGN.md` (from M1.3 onwards).
- **Test-first:** API tests are written, run and seen to fail, then implemented and run to pass. The same order applies to Playwright tests.
- **Done means all of these:**
  - `dotnet test backend` passes;
  - `pnpm --dir admin test:e2e` passes (isolated stack, see M1.3);
  - `pnpm --dir admin check:brand` passes;
  - `pnpm --dir admin build` and lint are clean;
  - screenshots of the module's screens at 1440x900 and 390x844 are in `docs/screens/m<N>/`, have been looked at, and any problems fixed;
  - the handover is written;
  - work is committed and tagged `m<N>`.
- **Handover:** `docs/handover/M<N>-<slug>.md`, following `docs/handover/TEMPLATE.md`. It includes a **"Try it yourself"** click-through for the user, covering:
  - endpoints, admin routes, entities and migrations added;
  - test counts with the commands used;
  - deviations from the plan, known gaps, and notes for the next module.
- **Review gate:** a fresh reviewer checks each module against its tests, the spec and Global Constraints. Then the controller walks the screens in the Obscura browser, and **the user tries it before the next module starts**.
- **Order:** sequential, because modules share `AppDbContext` and migrations: M1.3 → M1.4 → M2 → M3 → M4 → M5 → M6 → M7 → M8 → M8.5 → M8.6 → M8.7 → M9.

**Demo users** (`Seed:DemoUsers=true`, password `Passw0rd!`):
- `owner@demo.local` (Owner)
- `manager@demo.local` (Manager)
- `staff@demo.local` (Staff)
- `customer@demo.local` (not staff)

**Existing building blocks** (from M0–M1.2; read the handovers for details):
- **API:** `ApiFactory` (`Anonymous()`, `NoKey()`, `ClientAs(email)`), `MapAdmin()`, `Permissions`, `Paged<T>`, `StoreOptions`.
- **Admin:** server-only `api()`, `session.ts`, `requirePermission`, `can()`, `nav.ts` + `firstSection`, `ActionForm`.
- **Admin kit:** `components/ui/*` (Button, Field, PageHeader, DataTable, Badge, EmptyState, Notice), `?saved=` flash notices, `brand/` layer + `check:brand`.
- **e2e:** `loginAs`, `uniq`.

---

### Task M1.3: Foundations hardening + isolated e2e stack

**Spec:** §7.1 fork conventions, §7.2 (permissions, duplicates, API access), §7.6 (e2e isolation). Source: the whole-progress review, Part A.

**Files:**
- Modify (backend):
  - `Data/AppDbContext.cs` (`partial` + `partial void OnModelCreatingStore(ModelBuilder b)` called last);
  - `Auth/AuthSetup.cs` (view policies accept manage; `AnyOf` helper);
  - `Auth/Permissions.cs`;
  - `Features/Staff/StaffEndpoints.cs` (any edit of an Owner by a non-Owner → 403);
  - `Program.cs` (the shared 23505 → 409 `duplicate` handler).
- Create: `Common/DuplicateKey.cs`.
- Modify (tests):
  - `ApiFactory.cs`:
    - default config = GST store (`Store:Gstin=29ABCDE1234F1Z5`, `Store:StateCode=29`, `Store:LegalName`, `Store:Address`, `Store:PaymentMethods=COD,BankTransfer,UPI`, `Store:UpiId=demostore@okhdfcbank`, `Store:UpiPayee=Demo Store`);
    - `Logging:LogLevel:Microsoft.EntityFrameworkCore=Warning`, `RateLimit:PermitLimit=100000`;
    - a token cache in `ClientAs`;
    - `Variant(IDictionary<string,string?> overrides)` → a derived factory on the same containers;
    - `Task<Guid> UserIdAsync(string email)` via `UserManager`.
  - `StaffRoleTests.cs`: use `UserIdAsync`; the seeder test asserts owners before == after and `owner@demo.local` ∈ Owner; no `Assert` in `finally`.
  - `SkeletonTests.cs`: payment methods *contain* COD and BankTransfer.
- Modify (admin):
  - `src/lib/api.ts` and `src/app/login/actions.ts` forward `X-Client-IP` from `x-forwarded-for` / `x-real-ip`;
  - `next.config.ts`: `distDir: process.env.NEXT_DIST_DIR ?? ".next"`;
  - `e2e/helpers.ts` and `e2e/global-setup.ts` read the API URL and key from env.
- Create: `docker-compose.e2e.yml`, `admin/e2e/global-teardown.ts`.
- Modify: `admin/playwright.config.ts`, `docker-compose.yml` (add Mailpit; `Blob__PublicBaseUrl`).

**Interfaces:**
- Produces:
  - `Permissions.AnyOf(params string[] perms)` returns a policy name registered on demand (e.g. `"any:products.view|categories.view"`).
  - Every `*.view` policy is satisfied by `*.view` or `*.manage`.
  - `ApiFactory.Variant(overrides)`, `ApiFactory.UserIdAsync(email)` and the cached `ClientAs(email)`.
  - **e2e stack:**
    - `docker compose -p ecom-e2e -f docker-compose.yml -f docker-compose.e2e.yml up -d --build --wait` runs the API on `:18080`, Mailpit on `:18025` (UI/API) and `:11025` (SMTP), Azurite on `:20000`, and Postgres on tmpfs.
    - Its settings: `Seed__DemoUsers=true`, `Api__Key=e2e-key`, the same GST store settings as `ApiFactory`, `Email__Smtp__Host=mailpit`, `RateLimit__PermitLimit=100000`.
    - Playwright's `globalSetup` starts it and `globalTeardown` runs `down -v` (keep it with `E2E_KEEP=1`).
    - The `webServer` runs `NEXT_DIST_DIR=.next-e2e next build && NEXT_DIST_DIR=.next-e2e next start -p 3101` with `API_URL=http://localhost:18080` and `API_KEY=e2e-key`. A production build sidesteps Next 16's one-`next dev`-per-directory lock and matches what users run.
  - The dev stack (`:8080`, `:3001`, `:8025`) is never touched by tests.
  - Dev compose gains `mailpit` (`axllent/mailpit`, SMTP `1025`, UI `8025`) and `Blob__PublicBaseUrl=http://localhost:10000/devstoreaccount1`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `ManagePermission_ImpliesView` (a role with only `products.manage` can `GET` a `products.view` endpoint; use the `/admin/me` permissions plus a test-only endpoint registered by the factory, or the staff list with `staff.manage`)
  - `AnyOf_AllowsEitherPermission`
  - `NonOwner_CannotEditOwner_403` (rename or role change)
  - `DuplicateKey_Race_Maps409` (two concurrent role creates with the same name: one 201 or 409 `role_exists`, the other 409; never 500)
  - `Variant_OverridesConfig` (a variant with `Store:Gstin=""` reports no GSTIN in `/store/settings`, while the default factory is unchanged)
  - `ClientAs_CachesToken` (the second call makes no `/auth/login` request)
  - `AppDbContext_IsPartial_WithStoreHook` (reflection: the partial method exists)
- [ ] **2. Run.** Expected: FAIL. Then implement, and run `dotnet test backend`. Expected: all pass, with no EF SQL noise in the output.
- [ ] **3. Write failing UI tests.** `e2e_stack_is_isolated` (`API_URL` resolves to `:18080`), plus `client_ip_forwarded` (login from Playwright with `X-Forwarded-For: 203.0.113.9`; the API's last-seen client IP for that request, logged at Debug and exposed only in the Test environment via the response header `X-Seen-Client-IP`, equals it). Run them on the new stack. Expected: FAIL, then implement so that all existing UI tests pass on the isolated stack.
- [ ] **4. Write the handover** `M1.3-hardening.md` (includes how to run e2e and dev side by side), then commit `chore(m1.3): hardening, isolated e2e stack` and tag `m1.3`.

---

### Task M1.4: "Quiet chrome" admin redesign

**Spec:** §7.3 (design direction, screens). **Mock-up:** `#dashboard`, `#staff`, `#staff/edit`, `#roles`, `#roles/edit`, and the login screen.

**Files:**
- Modify: `admin/src/app/(admin)/layout.tsx`, `admin/src/app/globals.css`, `admin/src/brand/*`, `admin/src/components/ui/*`, `admin/src/app/(admin)/nav.ts` (keep this path and its `perms: string[]` shape; `firstSection`, `[section]`, the 403 link and the rbac tests depend on them)
- Modify: staff, roles, dashboard, 403 and placeholder pages, plus the login page (restyle only)
- Create: `admin/src/components/ui/tabs.tsx`, `card.tsx`, `status-dot.tsx`, `motion/*` (client-only wrappers)
- Rewrite: `admin/DESIGN.md`. Update: `admin/BRANDING.md`, `admin/scripts/check-brand.*`

**Interfaces:**
- Consumes: the M1.2 brand layer and kit, and the M1.3 e2e stack.
- Produces:
  - **Nav groups** in `nav.ts` (adds `group: "Catalog"|"Sales"|"Team"|"Settings"|null` and `icon` to the existing `{label, href, perms[]}` entries). Each group and its items:
    - (no group): Dashboard;
    - Catalog: Products, Categories, Collections, Product types;
    - Sales: Orders, Customers, Discounts;
    - Team: Staff, Roles;
    - Settings: Email templates.
    
    "Inventory" and "Attributes" are removed. Unbuilt sections keep the placeholder page.
  - **Kit components:**
    - `Card` (title + optional actions + body);
    - `Tabs` (URL-driven via `?tab=`, server-rendered links, `aria-current`);
    - `StatusDot` (tone + text);
    - `FormPage` layout (main column of Cards + side column, Save and Cancel top right);
    - Framer Motion wrappers `NavPill`, `FadeIn` and `Toast`, which honour `prefers-reduced-motion` and never hide server-rendered content.
  - **Brand tokens:** the same six in `brand.css`. `check:brand` pairs, per spec §7.3:
    - panel on surface ≥ 4.5;
    - panel on rail ≥ 4.5;
    - panel-ink on panel ≥ 4.5;
    - accent-ink on accent ≥ 4.5;
    - ink and ink-muted on canvas and surface ≥ 4.5;
    - focus ring rule unchanged.

**Steps:**
- [ ] **1. Write failing Playwright tests** (on the isolated stack from M1.3):
  - `nav_groups_render_with_icons` (group headings Catalog/Sales/Team/Settings visible; Inventory and Attributes links absent)
  - `active_nav_item_is_marked` (kept; `aria-current="page"`)
  - `tabs_are_links_and_mark_current` (role editor or a staff detail uses `Tabs`; works with JS disabled)
  - `save_bar_is_top_right_on_form_pages` (Save button is in the page header region on `/roles/new`)
  - `content_visible_without_js` (JS disabled: dashboard heading and nav visible)
  - `reduced_motion_disables_animation` (emulate `reducedMotion: 'reduce'`; nav pill has no transition)
  - all existing auth, rbac, login and design tests still pass after copy and markup updates
- [ ] **2. Run** `pnpm --dir admin test:e2e`. Expected: FAIL.
- [ ] **3. Implement:**
  - the shell, kit and motion wrappers;
  - restyled pages, matching the mock-up;
  - the `check:brand` pairs and the demo of a failing pair;
  - rewritten DESIGN.md (rules from spec §7.3, one usage snippet per component, and the DataTable whole-row-link caveat for row actions).
- [ ] **4. Run** the full Done list. Screenshots go in `docs/screens/m1.4/`, and are compared side by side with the mock-up at the same viewport.
- [ ] **5. Write the handover** `M1.4-quiet-chrome.md`, then commit `feat(m1.4): quiet chrome admin` and tag `m1.4`.

---

### Task M2: Categories, product types with attributes, vertical presets

**Spec:** §7.2 data model (Category, ProductType, AttributeDefinition), "Product types and attributes", seeding; §7.5. **Mock-up:** `#categories`, `#categories/edit`, `#product-types`, `#product-types/edit`.

**Files:**
- Create (backend): `Data/Category.cs`, `Data/ProductType.cs`, `Data/AttributeDefinition.cs`, `Features/Catalog/CategoryEndpoints.cs`, `Features/Catalog/ProductTypeEndpoints.cs`
- Create (presets): `backend/Ecom.Api/Presets/supplements.json`, `cars.json`, `kitchen.json` (`<EmbeddedResource>`, read through the assembly manifest, so they work in `bin/` and inside the image)
- Modify: `Data/Seed/Seeder.cs`
- Migration: `Catalog1`
- Tests: `CategoryTests.cs`, `ProductTypeTests.cs`, `PresetTests.cs`
- Create (admin): `(admin)/categories/**`, `(admin)/product-types/**`; e2e `categories.spec.ts`, `product-types.spec.ts`

**Interfaces:**
- Produces:
  - `Category { Guid Id; Guid? ParentId; string Name; string Slug; string? Description; string? ImageUrl; int SortOrder; bool IsActive }`. `Slug` is unique and generated from `Name` when omitted.
  - `ProductType { Guid Id; string Name (unique, case-insensitive); List<AttributeDefinition> Attributes }`.
  - `enum AttributeKind { Text, Number, Select, Bool }`.
  - `AttributeDefinition { Guid Id; Guid ProductTypeId; string Key; string Label; AttributeKind Kind; string[] Options; bool IsFilterable; bool IsPublic; int SortOrder }`. `Key` matches `^[a-z][a-z0-9_]*$` and is unique within its type. `Select` requires ≥ 1 option.
  - Categories (`categories.view` / `categories.manage`):
    - `GET /admin/categories` returns a tree (`AnyOf(categories.view, products.view)`, because the product form needs it);
    - `POST`, `PUT /{id}`, `DELETE /{id}` (409 `in_use` with children; the products check is added in M3);
    - `POST /admin/categories/reorder {ids[]}`.
  - Product types (`settings.manage`; `GET` uses `AnyOf(settings.manage, products.view)`, because the product form needs it):
    - `GET /admin/product-types` → `[{id, name, attributeCount, productCount}]`;
    - `GET /admin/product-types/{id}` (with attributes);
    - `POST {name}`, `PUT /{id} {name}`, `DELETE /{id}` (409 `in_use` if products use it; counted from M3);
    - `POST /admin/product-types/{id}/attributes`, `PUT /admin/product-types/{id}/attributes/{attrId}`, `DELETE …/{attrId}`, `POST …/attributes/reorder {ids[]}`.
  - Preset JSON: `{ "productTypes": [{ name, attributes: [AttributeDefinition…] }], "categories": [{name, slug, children?}], "products": [] }`. M3 fills `products`. `Seed:Preset` is `supplements|cars|kitchen|<empty>`, and seeding is idempotent, keyed by type name, attribute key and category slug.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `CreateCategory_GeneratesSlug` ("Whey Protein" → "whey-protein")
  - `CreateCategory_DuplicateSlug_409_duplicate`
  - `ChildCategory_ParentMustExist_400`
  - `DeleteCategory_WithChildren_409_in_use`
  - `Reorder_SetsSortOrder`
  - `Staff_CanViewCategories_CannotCreate_403`
  - `CreateType_DuplicateName_CaseInsensitive_409_duplicate`
  - `CreateAttribute_InvalidKey_400` ("Make Name")
  - `SelectAttribute_RequiresOptions_400`
  - `AttributeKey_UniqueWithinType_409_ButAllowedAcrossTypes`
  - `StaffWithProductsView_CanReadCategories`
  - `Manager_CanManageTypes`
  - `Staff_CannotManageTypes_403`
  - `StaffWithProductsView_CanReadTypes`
  - `Preset_Cars_SeedsCarTypeWithAttributes` (type "Car"; keys ⊇ `make, model, year, km_driven, fuel, transmission, owners, registration_state, vin`; `vin.IsPublic == false`)
  - `Preset_RunTwice_NoDuplicates`
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement** the entities, endpoints, seeder, three presets (spec §7.5, 2–4 categories each) and the migration.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `create_category_and_child` (child shows under parent)
  - `reorder_categories_persists`
  - `create_product_type_with_select_attribute` (the attribute opens its own form; Options editor only for Select)
  - `delete_type_in_use_shows_reason` (409 message rendered; uses a type seeded with a product from M3, so it is skipped until M3; mark `test.fixme` with a note)
  - `staff_sees_categories_read_only`
- [ ] **6. Implement** the admin screens from the kit, matching the mock-up. Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M2-catalog-structure.md`, then commit `feat(m2): categories, product types, presets` and tag `m2`.

---

### Task M3: Products — variants, stock, rich text, GST fields, images

**Spec:** §7.2 Product/ProductVariant, "Product description", "Stock", "Product types and attributes" (type change), §7.7 product tax data. **Mock-up:** `#products`, `#products/edit`.

**Files:**
- Create (backend): `Data/Product.cs`, `Data/ProductVariant.cs`, `Features/Catalog/ProductEndpoints.cs`, `Features/Catalog/AttributeValidator.cs`, `Features/Catalog/DescriptionSanitizer.cs`, `Features/Catalog/StockRules.cs`, `Features/Uploads/UploadEndpoints.cs`, `Common/TaxOptions.cs`
- Modify: `CategoryEndpoints.cs` and `ProductTypeEndpoints.cs` (409 when products exist), `Seeder.cs` (preset products)
- Migration: `Products`
- Tests: `ProductTests.cs`, `StockRulesTests.cs`, `SanitizerTests.cs`, `UploadTests.cs`
- Create (admin): `(admin)/products/**`, a rich-text editor client component; e2e `products.spec.ts`

**Interfaces:**
- Consumes: Category, ProductType/AttributeDefinition.
- Produces:
  - `enum ProductStatus { Draft, Active, Archived }`.
  - `Product`: fields per spec, plus `string? HsnCode; decimal GstRate`.
  - `ProductVariant { …; int Stock; bool TrackInventory = true; int LowStockThreshold = 5; uint Version /* xmin */ }`.
  - `class TaxOptions { decimal[] GstRates }` from section `Tax`, split from CSV (default `0,5,18,40`). `StoreOptions` gains `Gstin`.
  - **GST validation** (`HsnCode` = 4–8 digits, `GstRate` in `GstRates`):
    - when `Store:Gstin` is set, both are required;
    - when it isn't, both are optional and `GstRate` defaults to 0.
  - `static IReadOnlyList<string> AttributeValidator.Validate(JsonObject attrs, IReadOnlyList<AttributeDefinition> typeDefs)`. Errors: an unknown key for the product's type, a value of the wrong kind, or a Select value not in the options.
  - `static string DescriptionSanitizer.Clean(string html)` uses the spec allow-list exactly: `p, br, strong, b, em, i, h3, ul, ol, li, a[href]` with http/https/mailto. Everything else is stripped (tags removed, text kept). Script and style are removed with their content.
  - `static class StockRules`:
    - `void Apply(ProductVariant v, int delta)` throws `OutOfStockException(v.Id)` when `v.TrackInventory && v.Stock + delta < 0`. It is a no-op on stock when not tracked.
    - `string Availability(ProductVariant v)`: `InStock | Low | OutOfStock`. Untracked → `InStock`; `≤ 0` → `OutOfStock`; `≤ LowStockThreshold` → `Low`.
  - Products (`products.view` / `products.manage`):
    - `GET /admin/products?q=&categoryId=&productTypeId=&status=&page=`
    - `GET /admin/products/{id}`
    - `POST /admin/products {productTypeId, categoryId, name, slug?, description?, status, attributes, images[], hsnCode?, gstRate, variants[{id?, sku, name, options, price, compareAtPrice?, stock, trackInventory, lowStockThreshold, version?}]}`
    - `PUT /{id}`: same body, as a full replace of the variant list.
      - Omitted variants are deleted (409 `in_use` if order lines reference them, from M7 on).
      - **Stock is set directly**, but an existing variant must send the `version` it read. A stale version gets 409 `concurrency`, so a save can't overwrite a sale made meanwhile.
      - Changing `productTypeId` drops attribute values whose keys the new type lacks. The response lists `droppedAttributes[]`.
    - `DELETE /{id}` (409 `in_use` once orders reference it, from M7)
    - `POST /admin/products/bulk-status {ids[], status}`
  - Uploads: `POST /admin/uploads` (multipart `file`, `products.manage`; jpeg/png/webp, ≤ 5 MB, otherwise 400) → `{url}`, where `url = {Blob:PublicBaseUrl}/{container}/{blobName}`, so it is browser-reachable in dev (Azurite) and production.
  - **No-JS fallbacks** (spec §7.3):
    - the description is a `<textarea name="description">` that the toolbar enhances;
    - "Add variant" and the product-type select submit with `intent=add-variant|change-type`, and the server re-renders the form with the posted values kept.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `CreateProduct_WithTwoVariants_201`
  - `CreateProduct_NoVariants_400`
  - `CreateProduct_DuplicateSku_409_duplicate`
  - `CreateProduct_AttributeNotInType_400`
  - `CreateProduct_SelectValueNotInOptions_400`
  - `CreateProduct_GstStore_MissingHsn_400`
  - `CreateProduct_GstRateNotAllowed_400` (12)
  - `CreateProduct_NoGstinStore_HsnOptional_201`
  - `Description_IsSanitised` (`<script>`, `onclick`, `<img>`, `javascript:` href removed; allowed tags kept)
  - `UpdateProduct_SetsStockDirectly`
  - `UpdateProduct_StaleVariantVersion_409_concurrency`
  - `UpdateProduct_RemovesOmittedVariant`
  - `ChangeType_DropsUnknownAttributes_AndReportsThem`
  - `DeleteType_InUse_409`
  - `DeleteCategory_WithProducts_409`
  - `BulkArchive_SetsStatus`
  - `Staff_CannotCreateProduct_403`
  - `StockRules_Theory` (`(tracked,stock,threshold)→availability`; Apply below zero throws; untracked never throws)
  - `Upload_Png_ReturnsUrl_AndBlobExists`
  - `Upload_Exe_400`
  - `Upload_6MB_400`
  - `Preset_Supplements_SeedsDemoProducts` (≥ 3 products, each ≥ 1 variant, valid HSN/GST)
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement** the endpoints and helpers. Preset demo products: cars get 1 variant with stock 1; HSN 2106 / 18% for supplements, 6911 / 18% for crockery, 8703 / 18% for cars. Then add the migration.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `create_product_with_type_attributes_variants_and_image` (attribute fields come from the chosen type; upload `e2e/fixtures/sample.png`)
  - `rich_text_bold_and_list_survive_save`
  - `changing_type_warns_before_dropping_values`
  - `stale_stock_edit_shows_conflict_message` (edit stock in two tabs and save both)
  - `tax_fields_required_message_when_gstin_store` (the e2e stack sets `Store__Gstin`)
  - `archive_from_list`
- [ ] **6. Implement** the admin list and editor, matching `#products/edit`. Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M3-products.md`, then commit `feat(m3): products, variants, stock, GST fields` and tag `m3`.

---

### Task M4: Collections

**Spec:** §7.2 Collection/CollectionProduct, "Collections". **Mock-up:** `#collections`, `#collections/edit`.

**Files:**
- Create (backend): `Data/Collection.cs`, `Features/Catalog/CollectionEndpoints.cs`
- Migration: `Collections`
- Tests: `CollectionTests.cs`
- Create (admin): `(admin)/collections/**`, plus the "Collections" picker in the product editor's side column; e2e `collections.spec.ts`

**Interfaces:**
- Produces:
  - `Collection { Guid Id; string Name; string Slug (unique); string? Description; string? ImageUrl; bool IsActive; List<CollectionProduct> Products }`.
  - `CollectionProduct { Guid CollectionId; Guid ProductId; int SortOrder }` (composite PK).
  - Endpoints (`products.view` / `products.manage`):
    - `GET /admin/collections` → `[{id, name, slug, productCount, isActive}]`;
    - `GET /{id}` (products in order);
    - `POST`, `PUT /{id}`, `DELETE /{id}` (products untouched);
    - `PUT /admin/collections/{id}/products {productIds[]}` (full ordered replace; unknown ids give 400).
  - The product GET returns `collectionIds[]`, and the product PUT accepts `collectionIds[]`, which adds or removes memberships and appends to the end.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `CreateCollection_GeneratesSlug`
  - `SetProducts_KeepsOrder`
  - `SetProducts_UnknownProduct_400`
  - `DeleteCollection_LeavesProducts`
  - `ProductPut_CollectionIds_AddsAndRemoves`
  - `Staff_CannotManageCollections_403`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write failing UI tests:**
  - `create_collection_add_reorder_remove_products`
  - `product_editor_collection_picker_updates_membership`
- [ ] **5. Implement** the admin screens. Run `test:e2e`. Expected: all pass.
- [ ] **6. Write the handover** `M4-collections.md`, then commit `feat(m4): collections` and tag `m4`.

---

### Task M5: Public catalog API

**Spec:** §7.2 API surface (storefront catalog), §7.4.

**Files:**
- Create (backend): `Features/Catalog/StoreCatalogEndpoints.cs`, `Features/Catalog/AttributeFilter.cs`
- Modify: `Program.cs` (rate limiter)
- Migration: `CatalogSearch` (`pg_trgm` and a trigram index on `Product.Name`)
- Tests: `StoreCatalogTests.cs`
- Admin e2e: `catalog-visibility.spec.ts`

**Interfaces:**
- Produces:
  - `GET /store/categories` returns a tree of active categories.
  - `GET /store/collections` → `[{name, slug, description, imageUrl}]` (active only).
  - `GET /store/attributes?productType={name}`:
    - returns public and filterable definitions `[{key, label, kind, options[]}]`;
    - without `productType`, definitions from all types are merged by key (first label wins; Select options are unioned; a kind conflict excludes the key).
  - `GET /store/products?category=&collection=&productType=&q=&minPrice=&maxPrice=&sort=newest|price_asc|price_desc|name&page=&pageSize=&attr[key]=value`:
    - returns `Paged<{id, slug, name, image, priceFrom, compareAtPrice, availability, attributes}>` for **Active** products only;
    - `attributes` contains public keys only;
    - `category` includes descendants;
    - `collection` sorts by collection order when no `sort` is given.
  - **Filter semantics:** Select, Text and Bool match exactly. Number accepts `a..b` (inclusive, either end optional) or an exact value. Repeated keys are OR'd, and different keys are AND'd.
  - `static Result<IQueryable<Product>> AttributeFilter.Apply(IQueryable<Product> q, IDictionary<string,string[]> attrs, IReadOnlyList<AttributeDefinition> publicFilterable)`. Unknown, non-public or non-filterable keys, and numbers that don't parse, give 400.
  - `GET /store/products/{slug}` → `{id, slug, name, description (sanitised HTML), images[], productType, category{name,slug}, attributes[{key,label,value}] (public), variants[{id, name, options, price, compareAtPrice, availability}]}`. Returns 404 unless the product is Active.
  - **Rate limiter:** fixed window of `RateLimit:PermitLimit` (default 120) per minute per `X-Client-IP` on `/store/*` and `/auth/*` (falling back to the connection IP), returning 429. `ApiFactory` and the e2e stack raise the limit (M1.3). The rate-limit test uses `f.Variant({"RateLimit:PermitLimit":"3"})`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Products_OnlyActive`
  - `Products_CategoryIncludesDescendants`
  - `Products_ByCollection_InCollectionOrder`
  - `Products_ByProductType`
  - `Products_Search_q_CaseInsensitive`
  - `Products_PriceRange`
  - `Products_AttrEquality`
  - `Products_AttrNumberRange`
  - `Products_AttrMultiValue_OR`
  - `Products_BadAttrFilter_400`
  - `Products_PrivateAttr_NotFilterable_NotReturned`
  - `Attributes_MergedAcrossTypes`
  - `Attributes_ByType`
  - `Collections_OnlyActive`
  - `ProductBySlug_Draft_404`
  - `ProductBySlug_DescriptionIsSanitisedHtml`
  - `RateLimit_SameClientIp_429_DifferentIp_OK`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write a failing UI test.** `archiving_in_admin_hides_from_store_api` creates an Active product in the UI and checks the store API returns 200, archives it in the UI, then checks the store API returns 404. API calls use the e2e stack's key from env.
- [ ] **5. Run** `test:e2e`. Expected: all pass.
- [ ] **6. Write the handover** `M5-public-catalog.md`, then commit `feat(m5): public catalog api` and tag `m5`.

---

### Task M6: Discounts

**Spec:** §7.2 Discount, "Discounts". **Mock-up:** `#discounts`, `#discounts/edit`.

**Files:**
- Create (backend): `Data/Discount.cs`, `Features/Discounts/DiscountRules.cs`, `Features/Discounts/DiscountEndpoints.cs`
- Migration: `Discounts`
- Tests: `DiscountRulesTests.cs`, `DiscountEndpointTests.cs`
- Create (admin): `(admin)/discounts/**`; e2e `discounts.spec.ts`

**Interfaces:**
- Produces:
  - `enum DiscountType { Percent, Fixed }`.
  - `Discount { Guid Id; string Code (stored upper-case, unique); DiscountType Type; decimal Value; decimal? MinSubtotal; DateTimeOffset? StartsAt, EndsAt; int? MaxUses; int UsedCount; bool IsActive; uint Version /* xmin */ }`.
  - `record DiscountResult(bool Valid, decimal Amount, string? Error)`, where `Error` is one of `not_found | inactive | not_started | expired | used_up | min_subtotal`, checked in that order.
  - `static DiscountResult DiscountRules.Evaluate(Discount? d, decimal subtotal, DateTimeOffset now)`:
    - Percent: `round(subtotal × Value / 100)`;
    - Fixed: `min(Value, subtotal)`.
  - Endpoints (`discounts.view` / `.manage`):
    - `GET /admin/discounts` (with derived status `Active | Scheduled | Expired | UsedUp | Inactive`);
    - `POST`, `PUT /{id}`;
    - `DELETE /{id}` (409 `in_use` when `UsedCount > 0`).
  - Validation: `Value > 0`, Percent `≤ 100`, `EndsAt > StartsAt`.

**Steps:**
- [ ] **1. Write failing tests.**
  - `DiscountRulesTests` (theory):
    - `null → not_found`
    - `inactive`
    - `not_started`
    - `expired`
    - `used_up`
    - `min_subtotal`
    - `10% of 999.99 → 100.00`
    - `Fixed 500 on 300 → 300`
  - `DiscountEndpointTests`:
    - `Create_LowercaseCode_StoredUpper`
    - `DuplicateCode_CaseInsensitive_409_duplicate`
    - `Percent_Over100_400`
    - `Delete_Used_409`
    - `Staff_CannotView_403`
    - `List_DerivedStatus`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write failing UI tests:**
  - `create_percent_discount_with_window`
  - `percent_over_100_shows_error`
  - `deactivate_discount`
  - `staff_cannot_see_discounts_nav`
- [ ] **5. Implement** the admin screens. Run `test:e2e`. Expected: all pass.
- [ ] **6. Write the handover** `M6-discounts.md`, then commit `feat(m6): discounts` and tag `m6`.

---

### Task M7: Checkout, orders with GST snapshot, saved addresses

**Spec:** §7.2 Order/OrderLine/CustomerAddress, "Orders and payment" (statuses only), "Guest checkout", "Customer addresses", Pricing, Shipping; §7.7 "Calculating tax", "Addresses".

**Files:**
- Create (backend): `Data/Order.cs`, `Data/OrderLine.cs`, `Data/OrderEvent.cs`, `Data/CustomerAddress.cs`, `Data/IndianStates.cs`, `Features/Orders/Checkout.cs`, `Features/Orders/GstCalculator.cs`, `Features/Orders/StockTaker.cs`, `Features/Orders/StoreOrderEndpoints.cs`, `Features/Customers/AddressEndpoints.cs`
- Migration: `Orders`
- Tests: `GstCalculatorTests.cs`, `CheckoutTests.cs`, `PlaceOrderTests.cs`, `CustomerOrderTests.cs`, `AddressTests.cs`
- Create (admin): `(admin)/orders/page.tsx` (list with status tabs and email search); e2e `orders-visible.spec.ts`

**Interfaces:**
- Consumes: `StockRules`, `DiscountRules`, `StoreOptions`, `TaxOptions`.
- Produces:
  - Enums: `OrderStatus { Pending, Confirmed, Shipped, Delivered, Cancelled }`, `PaymentStatus { Unpaid, PartiallyPaid, Paid, PartiallyRefunded, Refunded }`.
  - `Order`, `OrderLine` and `OrderEvent`: fields exactly as in the spec data-model table, including:
    - the GST fields, shipping tax fields, `AmountRefunded`, `ReturnedTotal` (0 until M8.6) and `uint Version` (`xmin`) on `Order`;
    - `LineTotal` (pre-discount) and `LineDiscount` on `OrderLine`;
    - no `Notes` column.
    - `Number` is human-readable and unique (format is the builder's call).
  - `enum OrderEventKind { Status, Note, Address, Payment, Refund, Return, Invoice }`.
  - `static void OrderEvents.Add(AppDbContext db, Order o, OrderEventKind kind, string text, Guid? byUserId)`. Placing an order adds `Status: "Order placed"`.
  - `static Task<bool> StockTaker.TryTakeAsync(AppDbContext db, Guid variantId, int qty)` does the conditional `ExecuteUpdate`: `stock = stock − qty WHERE id = @id AND (NOT track_inventory OR stock >= qty)`, returning whether it updated a row.
  - `static Task<bool> StockTaker.TryUseDiscountAsync(AppDbContext db, Guid discountId)` does `used_count = used_count + 1 WHERE id = @id AND (max_uses IS NULL OR used_count < max_uses)`.
  - Both run inside the order transaction, which rolls back on any failure.
    - `AccessToken` is 32 random bytes, base64url.
    - `ShippingAddress` is `{fullName, phone, line1, line2?, city, stateCode, pincode}`.
  - `IndianStates.All`: `(string Code, string Name)[]` of the GST state codes. A `stateCode` not in the list is a 400.
  - `CustomerAddress`: per spec. `/store/me/addresses`:
    - `GET` lists them;
    - `POST`, `PUT /{id}`, `DELETE /{id}`;
    - `POST /{id}/default`.
    
    One default per user; the first address becomes default. Another user's address gives 404.
  - `StoreOptions` gains `StateCode`, `LegalName`, `Address`, `UpiId`, `UpiPayee`. Startup fails fast if `Gstin` is set and its first two digits ≠ `StateCode`.
  - **GST calculator:**
    - `record LineTax(decimal Taxable, decimal Cgst, decimal Sgst, decimal Igst)`.
    - `static LineTax GstCalculator.ForLine(decimal value, decimal rate, bool intraState)` uses **equal halves** (spec §7.7). With `tax = value − round(value / (1 + rate/100))`:
      - intra-state: `Cgst = Sgst = round(tax/2)` and `Taxable = value − Cgst − Sgst`;
      - inter-state: `Igst = tax` and `Taxable = value − Igst`.
    - `static OrderTax GstCalculator.ForOrder(IReadOnlyList<(decimal LineTotal, decimal Rate)> lines, decimal discount, decimal shipping, bool intraState, bool gstEnabled)` → per line `(LineDiscount, LineTax)`, a shipping `LineTax` (at the max line rate) and the totals:
      - `LineDiscount_i = round(discount × LineTotal_i / Σ LineTotal)` for every line but the last; the last line takes the remainder;
      - every line's `Taxable + Cgst + Sgst + Igst == LineTotal − LineDiscount`;
      - the order totals include the shipping line;
      - with GST disabled, all tax is 0 and taxable equals the value.
  - `record QuoteRequest(List<QuoteLine> Lines, string? DiscountCode, string? StateCode)`, with `QuoteLine(Guid VariantId, int Qty)`.
  - `Quote { lines[QuotedLine], subtotal, discountCode?, discountTotal, discountError?, shippingTotal, total, tax? {taxableTotal, cgstTotal, sgstTotal, igstTotal} (only when StateCode given), errors[LineError] }`. `LineError.Code` is `not_found | inactive | out_of_stock | insufficient_stock`.
  - **Shipping:** `Subtotal − DiscountTotal ≥ FreeShippingOver ? 0 : FlatShipping`. A `FreeShippingOver` of 0 disables free shipping.
  - `POST /store/checkout/quote` always returns 200, with errors inside.
  - `POST /store/orders {lines, email, address? | addressId?, paymentMethod, discountCode?, buyerGstin?}`:
    - exactly one of `address` and `addressId`; `addressId` needs customer auth and must be the caller's;
    - `buyerGstin` must match the 15-character GSTIN pattern (400 otherwise);
    - `paymentMethod` must be in `Store:PaymentMethods` (400 otherwise);
    - in one transaction:
      - requote; 409 on line errors or a discount error;
      - `StockTaker.TryTakeAsync` per line (false → roll back, 409 `out_of_stock`);
      - `StockTaker.TryUseDiscountAsync` (false → roll back, 409 `discount_invalid`);
    - the address is snapshotted, along with `PlaceOfSupply = stateCode` and the GST breakdown from `ForOrder`;
    - an `OrderEvent` is added;
    - → 201 `{number, accessToken, total}`.
  - On create: `UserId` is the caller's id or null (never looked up by email), Status `Pending`, PaymentStatus `Unpaid`, `AmountPaid = AmountRefunded = 0`.
  - `GET /store/orders/{number}?token=` → detail (lines, totals, tax, status, payment status, balanceDue). A wrong number or token gives the same 404.
  - `GET /store/me/orders` (`Paged`) and `/store/me/orders/{number}`: another user's order gives 404.
  - `GET /admin/orders?q=&status=&paymentStatus=&from=&to=&page=` (`orders.view`). `q` matches the number or the email.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `GstCalculator_ForLine_Theory`:
    - `(1180, 18, intra) → taxable 1000.00, cgst 90.00, sgst 90.00`
    - `(1180, 18, inter) → taxable 1000.00, igst 180.00`
    - `(999.99, 5, intra) → 952.37 / 23.81 / 23.81`
    - `(2351.91, 18, intra) → tax 358.77, cgst = sgst = 179.39, taxable 1993.13`
    - `(846.09, 18, intra) → 717.03 / 64.53 / 64.53`
    - `(100, 0, intra) → 100 / 0 / 0`
  - `GstCalculator_ForOrder_MockupOrder` (Whey 2,499 + Creatine 899 at 18%, FIRST200 discount ₹200, intra-state, free shipping):
    - LineDiscount 147.09 / 52.91;
    - values 2,351.91 / 846.09;
    - taxable 1,993.13 / 717.03, CGST = SGST 179.39 / 64.53;
    - order taxable 2,710.16, CGST 243.92, SGST 243.92, total 3,198.00 exactly.
  - `GstCalculator_ForOrder_RandomizedNoDrift` (property-style loop of 500 random carts: per-line and order sums reconcile to the paisa)
  - `Quote_PricesFromServer`
  - `Quote_InsufficientStock_LineError`
  - `Quote_ArchivedProduct_LineError_inactive`
  - `Quote_FreeShippingThreshold`
  - `Quote_InvalidDiscount_ReportsError_NoAmount`
  - `Quote_WithStateCode_ReturnsTax`
  - `PlaceOrder_Guest_201_UserIdNull_StockDecremented`
  - `PlaceOrder_GuestWithExistingCustomerEmail_NotLinked`
  - `PlaceOrder_Authenticated_LinksUser`
  - `PlaceOrder_WithAddressId_SnapshotsAddress`
  - `PlaceOrder_OtherUsersAddressId_404`
  - `PlaceOrder_BothAddressAndAddressId_400`
  - `PlaceOrder_UnknownPaymentMethod_400`
  - `PlaceOrder_InvalidStateCode_400`
  - `PlaceOrder_InvalidBuyerGstin_400`
  - `PlaceOrder_IntraState_CgstSgst_Snapshotted`
  - `PlaceOrder_InterState_Igst_Snapshotted`
  - `PlaceOrder_DiscountSpreadAcrossLines_TotalsReconcile`
  - `PlaceOrder_NoGstinStore_ZeroTax`
  - `PlaceOrder_OutOfStock_409_NoPartialWrites`
  - `PlaceOrder_LastUnit_Concurrent_OneWins`
  - `PlaceOrder_WellStocked_10Concurrent_AllSucceed` (stock 50; 10 parallel orders of 1 → all 201, stock 40)
  - `PlaceOrder_DiscountAtMaxUses_Concurrent`
  - `PlaceOrder_AddsPlacedEvent`
  - `PlaceOrder_ShippingTaxStored` (non-free shipping: shipping tax fields set; order totals include them)
  - `EditingSavedAddress_DoesNotChangePastOrder`
  - `Addresses_FirstIsDefault_SetDefaultMovesIt`
  - `Addresses_OtherUser_404`
  - `GuestLookup_WrongToken_404`
  - `GuestLookup_CorrectToken_200`
  - `MeOrders_OnlyOwn`
  - `AdminOrders_SearchByEmail`
  - `ProductDelete_WithOrders_409` (closes the M3 note)
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write a failing UI test.** `api_placed_guest_order_appears_in_admin`: place an order via the e2e API; as staff, the orders list (Pending tab, email search) shows it as Pending and Unpaid.
- [ ] **5. Implement** the orders list, matching `#orders`. Run `test:e2e`. Expected: all pass.
- [ ] **6. Write the handover** `M7-checkout-orders.md`, then commit `feat(m7): checkout, orders, GST snapshot, addresses` and tag `m7`.

---

### Task M8: Order management — status, payments and refunds, UPI, shipping, customers, dashboard

**Spec:** §7.2 "Orders and payment", "Money on the order", "Cancelling an order that holds money", "Customer addresses" (admin and audit); §7.7 "UPI payment method". **Mock-up:** `#orders/edit` (General, Shipping and Payments tabs), `#customers`, `#customers/edit`, `#dashboard`.

**Files:**
- Create (backend): `Data/OrderPayment.cs`, `Features/Orders/OrderTransitions.cs`, `Features/Orders/OrderMoney.cs`, `Features/Orders/UpiLink.cs`, `Features/Orders/AdminOrderEndpoints.cs`, `Features/Customers/CustomerEndpoints.cs`, `Features/Dashboard/DashboardEndpoints.cs`
- Migration: `Payments`
- Tests: `OrderTransitionTests.cs`, `OrderMoneyTests.cs`, `OrderManagementTests.cs`, `UpiTests.cs`, `CustomerTests.cs`, `DashboardTests.cs`
- Create (admin): `(admin)/orders/[number]/**` (tabs: General, Shipping, Payments), `(admin)/customers/**` (Overview, Addresses), and the dashboard; e2e `order-flow.spec.ts`, `payments.spec.ts`, `customers.spec.ts`, `dashboard.spec.ts`

**Interfaces:**
- Produces:
  - `static bool OrderTransitions.CanMove(OrderStatus from, OrderStatus to)`. Allowed:
    - `Pending→Confirmed`
    - `Pending→Cancelled`
    - `Confirmed→Shipped`
    - `Confirmed→Cancelled`
    - `Shipped→Delivered`
  - `enum PaymentKind { Payment, Refund }`, `enum PaymentResult { Successful, Failed }`.
  - `OrderPayment`: per spec. `Amount > 0`.
  - `static void OrderMoney.Recalculate(Order o, IReadOnlyCollection<OrderPayment> rows)` sets `AmountPaid`, `AmountRefunded` and `PaymentStatus` exactly per spec §7.2 "Money on the order", including the precedence order and `NetTotal = Total − ReturnedTotal`.
  - `static decimal OrderMoney.BalanceDue(Order o)`: `Status == Cancelled ? 0 : max(0, Total − ReturnedTotal − AmountPaid)`.
  - `static decimal OrderMoney.Held(Order o) => AmountPaid − AmountRefunded`.
  - **Concurrency:** every mutation below loads the order, changes it and saves under `Order.Version`. `DbUpdateConcurrencyException` gives 409 `concurrency`.
  - **Events:** each mutation adds an `OrderEvent` (status change, payment, refund, address, note).
  - Admin order endpoints (`orders.manage` unless noted):
    - `GET /admin/orders/{number}` (`orders.view`): full detail plus `balanceDue`, `held`, `payments[]` (both kinds) and `upiLink?`.
    - `PATCH /admin/orders/{number}/status {status, note?}`:
      - not allowed → 409 `invalid_transition`;
      - `→Cancelled` with `Held > 0` → 409 `money_held`;
      - `→Cancelled` restocks every line via `StockRules.Apply(+qty)`.
    - `POST /admin/orders/{number}/cancel {note?, refund?: {method, reference?}}`: in one transaction, inserts a Refund row for `Held` (required when `Held > 0`, otherwise 409 `money_held`), cancels and restocks.
    - `POST /admin/orders/{number}/payments {method, amount, result, reference?, note?}`:
      - on a Cancelled order → 409 `invalid_transition`;
      - `amount > BalanceDue` with `Successful` → 409 `over_balance`;
      - Failed attempts are otherwise always accepted.
    - `POST /admin/orders/{number}/refunds {amount, method, reference?, note?}`: `amount > Held` → 409 `over_refund`.
    - `PUT /admin/orders/{number}/shipping-address {address} | {addressId}` (only before Shipped, otherwise 409 `invalid_transition`): recomputes `PlaceOfSupply` and the GST split with `GstCalculator.ForOrder` (lines, shipping and totals), and adds an `Address` event `"Delivery address changed (state {old} → {new}; tax split {unchanged|changed})"`, by the staff user.
    - `POST /admin/orders/{number}/notes {text}` adds a `Note` event. Notes are append-only.
    - The order detail returns `events[]` (newest first), which the General tab renders as the timeline plus a note composer.
    - `GET /admin/orders/{number}/upi-qr.svg` (`orders.view`): an SVG of `upiLink` via QRCoder. 404 when UPI isn't the method or nothing is due.
  - `static string UpiLink.For(Order o, StoreOptions s)` → `upi://pay?pa={UpiId}&pn={Uri.EscapeDataString(UpiPayee)}&am={BalanceDue.ToString("0.00", CultureInfo.InvariantCulture)}&cu=INR&tn={Uri.EscapeDataString("Order " + Number)}`. Spaces are encoded as `%20`, matching the mock-up. It is present only when `PaymentMethod == "UPI"` and `BalanceDue > 0`, which is never on a Cancelled order.
  - The store order detail (guest and me) also returns `upiLink?`, and `GET /store/orders/{number}/upi-qr.svg?token=`.
  - Customers:
    - `GET /admin/customers?q=&page=` (`customers.view`, non-staff) → `{id, email, fullName, phone, orderCount, totalSpent (Σ Held), isBlocked, createdAt}`;
    - `GET /{id}` (orders + addresses);
    - `PUT /{id}/blocked` (`customers.manage`; rotates the security stamp).
    - Every `/admin/customers/{id}` route returns **404 for staff users**, so `customers.manage` can never touch staff or Owners.
  - `GET /admin/dashboard` (`orders.view`) → `{ ordersToday, revenue7d, revenue30d (Σ Held of non-cancelled orders by CreatedAt), pendingOrders, lowStock[], latestOrders[5] }`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Transitions_Table` (all 25 pairs)
  - `OrderMoney_Theory`:
    - no rows → Unpaid
    - partial → PartiallyPaid
    - full → Paid
    - failed rows ignored
    - full, then refund part → PartiallyRefunded with BalanceDue 0
    - refund all → Refunded
    - partial payment, refund it, then pay again → PartiallyRefunded, with BalanceDue still showing
    - Cancelled → BalanceDue 0 whatever was paid
    - `ReturnedTotal` set → BalanceDue and Paid computed on `NetTotal`
  - `RecordPayment_Partial_ThenFull` (₹50,000 deposit of ₹6,50,000 → PartiallyPaid; the rest → Paid)
  - `RecordPayment_Failed_KeptButNotCounted`
  - `RecordPayment_OverBalance_409`
  - `Refund_DoesNotCreateBalanceDue` (paid in full, refund 300 → BalanceDue 0, no upiLink)
  - `Refund_OverHeld_409_over_refund`
  - `Cancel_Pending_Restocks`
  - `Cancel_WithMoneyHeld_409_money_held`
  - `CancelWithRefund_RefundsAndRestocks` (deposit refunded, PaymentStatus Refunded, Status Cancelled)
  - `Cancel_Twice_409_RestocksOnce`
  - `Cancel_Shipped_409`
  - `ShippingAddress_ChangeState_RecomputesTaxSplit_AndAddsEvent`
  - `ShippingAddress_AfterShipped_409`
  - `Payment_OnCancelledOrder_409`
  - `CancelledOrder_NoUpiLink`
  - `ConcurrentPayments_OneWins_NoOverpayment` (two parallel full payments → one 201, one 409 `concurrency` or `over_balance`)
  - `Notes_AreAppendOnlyEvents`
  - `BlockCustomer_StaffId_404`
  - `UpiLink_Format` (exact string)
  - `UpiLink_OnlyWhenUpiAndDue`
  - `UpiQr_ReturnsSvg`
  - `GuestUpiQr_WrongToken_404`
  - `Staff_CanRecordPayment` (Staff holds `orders.manage`)
  - `Customers_ExcludesStaff`
  - `Customers_TotalSpent_IsHeld`
  - `BlockCustomer_LoginFails`
  - `Staff_CannotBlockCustomer_403`
  - `Dashboard_CountsLowStockLatest`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write failing UI tests:**
  - `full_order_lifecycle`:
    1. Create a product with stock 3.
    2. Place an API order for qty 2; the product shows stock 1.
    3. Confirm the order.
    4. Record full payment; the badge shows Paid.
    5. Ship, then deliver; the General tab timeline shows each step.
  - `cancel_unpaid_restocks`
  - `cancel_with_deposit_requires_refund` (the Cancel dialog pre-fills the held amount; after confirming, the order shows Cancelled and Refunded)
  - `failed_payment_listed_not_counted`
  - `upi_order_shows_qr_and_link_for_balance` (the store's methods include UPI on the e2e stack)
  - `edit_shipping_state_adds_timeline_entry`
  - `add_staff_note_appears_in_timeline`
  - `customer_tabs_overview_and_addresses`
  - `block_customer`
  - `dashboard_shows_low_stock_and_latest`
- [ ] **5. Implement** the screens, matching `#orders/edit/general|shipping|payments`, `#customers/edit` and `#dashboard`. Run `test:e2e`. Expected: all pass.
- [ ] **6. Write the handover** `M8-order-management.md`, then commit `feat(m8): order management, payments, UPI, customers, dashboard` and tag `m8`.

---

### Task M8.5: GST tax invoices (HTML preview + PDF)

**Spec:** §7.7 "When the invoice is issued", "The PDF", "In the admin". **Mock-up:** `#orders/edit/invoice`, but **without** its "Rounding ₹0.01" row.

**Files:**
- Create (backend): `Data/Invoice.cs`, `Data/InvoiceSequence.cs`, `Features/Invoices/InvoiceNumbering.cs`, `Features/Invoices/InvoiceDocument.cs`, `Features/Invoices/InvoicePdf.cs`, `Features/Invoices/AmountInWords.cs`, `Features/Invoices/InvoiceEndpoints.cs`
- Modify: `AdminOrderEndpoints.cs` (the `→Shipped` transition issues the invoice in the same transaction)
- Migration: `Invoices`
- Tests: `InvoiceNumberingTests.cs`, `InvoiceTests.cs`, `AmountInWordsTests.cs`
- Create (admin): the order **Invoice** tab and a download route; e2e `invoice.spec.ts`

**Interfaces:**
- Produces:
  - `enum InvoiceKind { TaxInvoice, Receipt, CreditNote }`.
  - `Invoice` and `InvoiceSequence`: per spec. `InvoiceSequence.Series` is `{prefix}{yy-yy}`.
  - `static DateOnly IndiaTime.Today(DateTimeOffset now)` uses a fixed UTC+05:30 offset (no tzdata needed). The invoice date and the FY come from it.
  - `static Task<string> InvoiceNumbering.NextAsync(AppDbContext db, DateOnly istDate, string prefix)`:
    - FY runs 1 Apr–31 Mar;
    - format `{prefix}{yy-yy}-{seq:D6}`, ≤ 16 characters (startup validates the configured prefixes);
    - the next value comes from the atomic upsert `INSERT INTO invoice_sequences(series, next) VALUES (@s, 2) ON CONFLICT (series) DO UPDATE SET next = invoice_sequences.next + 1 RETURNING next - 1`, run in the caller's transaction. It is safe for the first number of a series, row-locked until commit, and consumes nothing on rollback.
    - Receipts use `Tax:InvoicePrefix`.
  - Unique partial index `Invoice(OrderId) WHERE Kind <> 'CreditNote'`.
  - Issuing adds an `Invoice` order event.
  - **Rendering in the chiseled image:**
    - embed a font that has U+20B9 (e.g. Noto Sans, OFL) as an `EmbeddedResource` and register it with QuestPDF's `FontManager`;
    - `static string IndianMoney.Format(decimal)` does Indian grouping by hand (`₹12,34,567.00`), with no culture data needed.
  - `record InvoiceDocument(...)` is the single source for both the HTML preview and the PDF. It covers:
    - kind, number or null (preview), date or null;
    - supplier (legal name, address, GSTIN, state);
    - recipient (name, address, buyer GSTIN), place of supply (name + code);
    - lines `[description, hsn, qty, unitPrice, discount, taxable, rate, cgst, sgst, igst, value]`, where `value = LineTotal − LineDiscount`, labelled "Value after discount", plus the shipping line (SAC 9965) from the stored shipping tax fields when non-zero;
    - totals (taxable, cgst, sgst, igst, total), `amountInWords`;
    - payment summary (method, paid, balance due);
    - `originalInvoice?` (credit notes only).
    
    It is built by `InvoiceDocument.ForOrder(Order o, Invoice? issued, StoreOptions s)`. There is **no rounding row**: lines sum exactly to the total (guaranteed by M7).
  - `static string AmountInWords.Rupees(decimal amount)` uses Indian numbering (thousand, lakh, crore) and paise.
  - `static byte[] InvoicePdf.Render(InvoiceDocument d)` uses QuestPDF (`LicenseType.Community`). Its title is "Tax invoice", "Receipt" or "Credit note".
  - **Issuing:** `→Shipped` creates exactly one invoice (`TaxInvoice` when there is a GSTIN, otherwise `Receipt`), dated on that day.
  - Endpoints:
    - `GET /admin/orders/{number}/invoice` (`orders.view`) → `InvoiceDocument` JSON (a preview with null number and date before Shipped);
    - `GET /admin/orders/{number}/invoice.pdf` (404 until issued);
    - `GET /store/orders/{number}/invoice.pdf?token=`;
    - `GET /store/me/orders/{number}/invoice.pdf` (owner only).
    
    PDFs return `Content-Disposition: attachment; filename="{Number}.pdf"`.
  - The store order detail (guest and me) gains `invoice?: {number, date, kind}`; the storefront builds its own download link.
  - The admin Invoice tab renders `InvoiceDocument`: a "Preview" badge before shipping, or the number, date and "Download PDF" after. Stores without a GSTIN have no Invoice tab; their receipt PDF is linked from the General tab once shipped.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Numbering_FyBoundary` (31 Mar 2027 → `INV26-27-…`; 1 Apr 2027 → `INV27-28-000001`)
  - `IndiaTime_0030IstOn1April_IsNewFy` (`DateTimeOffset` 2027-03-31T19:00Z → 2027-04-01 → FY 27-28)
  - `Numbering_Sequential_NoGaps`
  - `Numbering_Concurrent_20Parallel_UniqueAndContiguous` (on a fresh series, so the first-number race is covered)
  - `Ship_Twice_Concurrently_OneInvoice`
  - `IndianMoney_Format_Theory` (`1234567 → ₹12,34,567.00`, `999.5 → ₹999.50`, `0 → ₹0.00`)
  - `StoreOrderDetail_IncludesInvoiceAfterShip`
  - `Numbering_RolledBack_DoesNotConsume`
  - `Numbering_SeparateSeriesPerPrefix` (`INV` and `CN` count independently)
  - `Ship_IssuesInvoice_Once`
  - `Preview_BeforeShip_HasNoNumber`
  - `InvoiceDocument_LinesSumToTotal_NoRoundingRow`
  - `AdminInvoicePdf_ReturnsPdf_WithFilename`
  - `InvoicePdf_IntraState_ContainsCgstSgst`
  - `InvoicePdf_InterState_ContainsIgst` (PdfPig text: GSTINs, HSN, rate, totals, amount in words)
  - `GuestInvoicePdf_WrongToken_404`
  - `MeInvoicePdf_OtherCustomer_404`
  - `NoGstinStore_IssuesReceipt`
  - `AmountInWords_Theory`:
    - `3198 → "Rupees three thousand one hundred and ninety-eight only"`
    - `1180.50 → "Rupees one thousand one hundred and eighty and fifty paise only"`
    - `1500000 → "Rupees fifteen lakh only"`
    - `12345678.09 → "Rupees one crore twenty-three lakh forty-five thousand six hundred and seventy-eight and nine paise only"`
    - `1080 → "Rupees one thousand and eighty only"`
    - `100080 → "Rupees one lakh and eighty only"`
    - `0.50 → "Fifty paise only"`
    - `2000.00 → "Rupees two thousand only"`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write failing UI tests:**
  - `invoice_tab_shows_preview_before_ship` ("Preview" badge, HSN, the CGST/SGST columns for an intra-state order, no rounding row)
  - `ship_then_download_invoice` (filename matches `INV\d{2}-\d{2}-\d{6}\.pdf`)
  - `inter_state_order_shows_igst_columns`
- [ ] **5. Implement** the Invoice tab, matching `#orders/edit/invoice`. The PDF download goes through a Next server route, so the API key never reaches the browser. Run `test:e2e`. Expected: all pass, because the e2e stack runs the real chiseled image, so this also proves the PDF renders inside it. Commit a sample PDF to `docs/screens/m8.5/`, and open it to check the ₹ sign and the fonts.
- [ ] **6. Write the handover** `M8.5-gst-invoices.md`, then commit `feat(m8.5): GST tax invoices` and tag `m8.5`.

---

### Task M7.5: Server-side carts and customer order actions

**Spec:** §7.8 (user decision 2026-11-29), §7.2 "Pricing", "Guest checkout", "Cancelling an order that holds money", §7.4. No admin screens (user decision).

**Files:**
- Create (backend): `Data/Cart.cs`, `Data/CartLine.cs`, `Features/Carts/CartEndpoints.cs`, `Features/Carts/CartCleanup.cs` (a `BackgroundService`)
- Modify: `Features/Orders/StoreOrderEndpoints.cs`. Extract the place-order core into one method that both `POST /store/orders` and cart checkout call. Add the customer/guest cancel and the `status` filter on `/store/me/orders`.
- Migration: `Carts`
- Tests: `CartTests.cs`, `CartCheckoutTests.cs`, `CustomerCancelTests.cs`
- Docs: `docs/STOREFRONT.md` (new), handover `docs/handover/M7.5-carts.md`

**Interfaces:**
- Consumes: `Checkout` (quote and limits), the place-order path, `StockRules.Apply`, `OrderMoney`, `OrderEvents.Add`, `IndianStates`.
- Produces: the routes and rules in spec §7.8 exactly, plus:
  - **Cart view** (every cart response): `{id, status, lines[{variantId, qty, productName, variantName, productSlug, image, unitPrice, lineTotal, availability, error?}], discountCode?, discountError?, stateCode?, subtotal, discountTotal, shippingTotal, total, tax? {taxableTotal, cgstTotal, sgstTotal, igstTotal}, errors[]}`. It reuses the quote result shape where it can.
  - **Errors:**
    - 409 code `cart_closed`, a new code;
    - lines beyond the limits → 400;
    - an unknown variant on `PUT lines` → 400.
  - **Checkout response:** the same as `POST /store/orders`, 201 `{number, accessToken, total}`. Line errors and a discount error → 409, exactly as place-order.
  - **Config:** `Carts:GuestTtlDays` (default 30).

**Steps:**
- [ ] **1. Write failing API tests:**
  - **Guest cart access and contents:**
    - `GuestCart_Create_ReturnsIdAndToken_EmptyTotals`
    - `GuestCart_WrongToken_404_SameAsWrongId`
    - `GuestCart_TokenStoredHashed` (the token never appears in the Carts table)
    - `Cart_SetLine_AddsUpdatesAndZeroRemoves`
    - `Cart_RepricesLive_AfterPriceChange` (change the variant price → the cart total follows)
    - `Cart_UnknownVariant_400`
    - `Cart_OverLimits_400`
    - `Cart_OutOfStockLine_ShowsLineError`
  - **Discount and state:**
    - `Cart_Discount_AppliesAndReportsError` (valid code reduces the total; expired code → discountError, no amount)
    - `Cart_State_AddsGstSplit_UnknownState400`
  - **Customer cart and merge:**
    - `MeCart_CreatedOnFirstUse_OnePerCustomer`
    - `MeCart_StaffToken_403`
    - `GuestCartRoutes_CannotReachCustomerCart_404`
    - `Merge_AddsQuantities_CapsAtMax_MarksGuestMerged`
    - `Merge_WrongToken_404`
  - **Checkout:**
    - `Checkout_GuestCart_CreatesOrder_ConvertsCart`
    - `Checkout_Twice_409_cart_closed`
    - `Checkout_Concurrent_SameCart_OneOrder`
    - `Checkout_OutOfStock_409_CartStaysActive`
    - `Checkout_MeCart_WithAddressId`
    - `ClosedCart_RejectsChanges_409_cart_closed`
    - `CartCheckout_MatchesPlaceOrder_Totals` (the same lines through both paths give identical totals and GST)
  - **Clean-up:**
    - `Cleanup_DeletesStaleGuestAndClosedCarts_KeepsFreshAndCustomerActive`
  - **Customer and guest cancel:**
    - `CustomerCancel_Pending_Unpaid_CancelsAndRestocks`
    - `CustomerCancel_Confirmed_409_invalid_transition`
    - `CustomerCancel_MoneyHeld_409_money_held`
    - `CustomerCancel_OtherCustomersOrder_404`
    - `GuestCancel_WithToken_Works_WrongToken_404`
    - `MeOrders_StatusFilter`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass, and the concurrency tests pass 3 runs out of 3.
- [ ] **4. Write** `docs/STOREFRONT.md` (spec §7.4 and §7.8, with request and response examples) and the handover. Commit `feat(m7.5): server-side carts and customer order actions` and tag `m7.5`.

---

### Task M8.6: Returns and GST credit notes

> **Skipped for now (user decision 2026-11-29).**

**Spec:** §7.2 "Returns", "Money on the order"; §7.7 "Credit notes". **Mock-up:** `#orders/edit/returns`.

**Files:**
- Create (backend): `Data/OrderReturn.cs`, `Data/OrderReturnLine.cs`, `Features/Orders/ReturnEndpoints.cs`, `Features/Invoices/CreditNotes.cs`
- Modify: `InvoiceDocument.cs` (credit-note variant), `InvoiceEndpoints.cs`
- Migration: `Returns`
- Tests: `ReturnTests.cs`, `CreditNoteTests.cs`
- Create (admin): the order **Returns** tab, plus the credit-note list on the Invoice tab; e2e `returns.spec.ts`

**Interfaces:**
- Consumes: `OrderMoney`, `StockRules`, `InvoiceNumbering`, `InvoiceDocument`, `InvoicePdf`.
- Produces:
  - `OrderReturn` and `OrderReturnLine`: per spec.
  - `POST /admin/orders/{number}/returns {lines[{orderLineId, qty}], reason, restock, refundAmount, refundMethod?, note?}` (`orders.manage`), all in one transaction:
    - only on Shipped or Delivered orders (409 `invalid_transition` otherwise);
    - `qty` ≤ ordered − already returned, per line (409 `over_return`); at least one line with qty > 0;
    - `refundAmount` ≤ `Held` (409 `over_refund`); `refundMethod` is required when `refundAmount > 0`;
    - restocks with `StockRules.Apply(+qty)` when `restock`;
    - stores each `OrderReturnLine`'s `Value` and its credited `Taxable/Cgst/Sgst/Igst` (from `CreditNotes.ForReturn`, also for stores without a GSTIN, where the tax is 0), and adds `Σ Value` to `Order.ReturnedTotal`;
    - inserts a Refund `OrderPayment` (linked by `ReturnId`) when `refundAmount > 0`, then runs `OrderMoney.Recalculate`;
    - adds a `Return` order event;
    - saves under `Order.Version`;
    - when the order has a `TaxInvoice`, issues a `CreditNote` (`Tax:CreditNotePrefix`, default `CN`).
  - `GET /admin/orders/{number}/returns` → each return with its lines, refund and `creditNoteNumber?`.
  - `static CreditNoteLines CreditNotes.ForReturn(Order o, IReadOnlyList<OrderReturnLine> previous, IReadOnlyList<(OrderLine line, int qty)> returning)`. For each returned line:
    - `value = round((LineTotal − LineDiscount) × qty / Quantity)`;
    - CGST and SGST are equal halves of the line's per-unit share; IGST is the same pro rata share;
    - `taxable = value − tax`.
    
    When the return brings a line's cumulative returned qty up to the full ordered qty, that line takes the **remaining** amounts instead (original minus the stored previous credits), so credits never exceed the invoice and add up to it exactly. The PDF renders the stored amounts.
  - The store order detail gains `creditNotes[]: {number, date}`.
  - Credit-note PDFs:
    - `GET /admin/orders/{number}/credit-notes/{cn}.pdf`;
    - `GET /store/orders/{number}/credit-notes/{cn}.pdf?token=`;
    - `GET /store/me/orders/{number}/credit-notes/{cn}.pdf`.
    
    Each references the original invoice number and date.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Return_OnPending_409`
  - `Return_OverQty_409_over_return`
  - `Return_RefundOverHeld_409`
  - `Return_Restock_True_AddsStock_False_DoesNot`
  - `Return_WithRefund_UpdatesMoney_NoBalanceDue`
  - `Return_OnUnpaidCodOrder_ReducesBalanceDue` (delivered, unpaid; return one of two items → BalanceDue drops by that item's value)
  - `Return_StoresCreditedAmounts`
  - `Return_Concurrent_WithRefund_OneWins`
  - `Return_Multiple_CumulativeQtyEnforced`
  - `Return_OnInvoicedOrder_IssuesCreditNote`
  - `Return_NoGstinStore_NoCreditNote`
  - `CreditNote_Numbering_OwnSeries`
  - `CreditNote_ProRata_Theory`
  - `CreditNote_PartialReturns_NeverExceedInvoicedLine` (return 1 of 3, then 2 of 3: the credited sums equal the original line exactly)
  - `CreditNote_UsesOriginalPlaceOfSupply`
  - `CreditNotePdf_ReferencesOriginalInvoice` (PdfPig)
  - `GuestCreditNotePdf_WrongToken_404`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write failing UI tests:**
  - `record_partial_return_with_restock_and_refund` (the Returns tab lists it; Payments shows a Refund row; the Invoice tab lists credit note `CN\d{2}-\d{2}-\d{6}`)
  - `over_return_shows_error`
  - `download_credit_note`
- [ ] **5. Implement** the Returns tab, matching `#orders/edit/returns`, and the credit-note list. Run `test:e2e`. Expected: all pass.
- [ ] **6. Write the handover** `M8.6-returns-credit-notes.md`, then commit `feat(m8.6): returns and GST credit notes` and tag `m8.6`.

---

### Task M8.7: Transactional emails

**Spec:** §7.2 "Emails" (incl. reset URLs and provider), §7.6 (Mailpit). **Mock-up:** `#email-templates`, `#email-templates/edit`.

**Files:**
- Create (backend): `Data/EmailTemplate.cs`, `Features/Emails/EmailKeys.cs`, `Features/Emails/EmailRenderer.cs`, `Features/Emails/EmailLayout.html` (embedded), `Features/Emails/IEmailTransport.cs` with `SmtpTransport` (MailKit), `LogTransport` and `MemoryTransport` (tests), `Features/Emails/Emails.cs`, `Features/Emails/EmailTemplateEndpoints.cs`, `Features/Emails/IdentityEmailSender.cs`
- Modify: the order, payment, return and status endpoints (send after commit), and `AuthSetup.cs` (Identity email sender)
- Migration: `EmailTemplates`
- Tests: `EmailRendererTests.cs`, `EmailEventTests.cs`, `EmailTemplateEndpointTests.cs`
- Create (admin): `(admin)/email-templates/**` (form with live preview); e2e `emails.spec.ts` (reads the e2e Mailpit API at `:18025/api/v1/messages`)

**Interfaces:**
- Produces:
  - `EmailKeys`:
    - `OrderConfirmation`, `PaymentReceived`, `OrderShipped`, `OrderDelivered`;
    - `OrderCancelled`, `ReturnRecorded`, `Welcome`, `PasswordReset`.
    
    Seeded defaults per key (builder's wording, sentence case).
  - `EmailTemplate { string Key (PK); string Subject; string Heading; string Body; string? ButtonLabel; bool IsEnabled }`.
  - `static RenderedEmail EmailRenderer.Render(EmailTemplate t, IReadOnlyDictionary<string,string> values, EmailContext ctx)`:
    - fills `{{placeholder}}` and leaves unknown ones as typed;
    - HTML-encodes every value;
    - produces `{subject, html, text}` using the shared layout (store name, heading, body paragraphs, optional order summary, optional button, footer).
  - Placeholders:
    - `customer_name`, `store_name`, `order_number`, `order_total`;
    - `amount_paid`, `balance_due`, `refund_amount`;
    - `order_link` = `{Store:StorefrontUrl}/orders/{number}?token={AccessToken}`. Order emails' buttons use it; the storefront shows the order, the UPI QR code and the invoice links;
    - `upi_link` (OrderConfirmation only, when UPI; the raw `upi://` link for phones);
    - `confirm_link` (Welcome / confirmation) = `{Email:CustomerConfirmUrl}?userId=&code=`;
    - `reset_link` (PasswordReset).
  - **No link in any email points at the API host.**
  - `interface IEmailTransport { Task SendAsync(MimeMessage m, CancellationToken ct) }`. Three implementations, picked by config: SMTP when `Email:Smtp:Host` is set, Log otherwise, Memory in tests.
  - `Emails.TrySendAsync(string key, string to, IReadOnlyDictionary<string,string> values, EmailContext ctx)`: skips disabled templates, catches and logs every exception, and never throws. Callers invoke it **after** their transaction commits.
  - **Events:**
    - place order → OrderConfirmation;
    - successful Payment row → PaymentReceived;
    - →Shipped → OrderShipped;
    - →Delivered → OrderDelivered;
    - →Cancelled (either route) → OrderCancelled;
    - return recorded → ReturnRecorded;
    - customer register → Welcome, carrying the confirmation link. This uses `IEmailSender<AppUser>.SendConfirmationLinkAsync`, rewriting Identity's API-host link to `confirm_link` (parse `userId` and `code` from Identity's link). Resend-confirmation and email change send the same template with the subject "Confirm your email".
    - `/auth/forgotPassword` → PasswordReset, through `IEmailSender<AppUser>.SendPasswordResetCodeAsync`, with `reset_link` = `Email:StaffResetUrl` or `Email:CustomerResetUrl` (by `IsStaff`) + `?email=&code=` URL-encoded. Identity only sends to confirmed emails.
  - Staff created in the admin get `EmailConfirmed = true` (M1 staff create is updated here).
  - Endpoints (`settings.manage`):
    - `GET /admin/email-templates`;
    - `GET` and `PUT /admin/email-templates/{key}`;
    - `POST /admin/email-templates/{key}/test` sends to the caller's email with sample values;
    - `POST /admin/email-templates/{key}/preview {subject, heading, body, buttonLabel}` → rendered HTML for the live preview (no save).
  - Config (`Email:*`): `From`, `Smtp:Host`, `Smtp:Port`, `Smtp:User`, `Smtp:Password`, `Smtp:UseTls`, `StaffResetUrl`, `CustomerResetUrl`. Dev and e2e compose point SMTP at Mailpit.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Render_FillsKnown_LeavesUnknown`
  - `Render_HtmlEncodesValues` (customer name `<b>x</b>` is escaped)
  - `Render_DisabledTemplate_NotSent`
  - `PlaceOrder_SendsConfirmation_AfterCommit`
  - `PlaceOrder_UpiOrder_ConfirmationHasUpiLink`
  - `FailedSend_DoesNotFailOrder` (the transport throws; the order is still 201)
  - `RolledBackOrder_SendsNothing`
  - `SuccessfulPayment_SendsPaymentReceived_FailedDoesNot`
  - `Ship_SendsShipped_WithInvoiceLink`
  - `Cancel_SendsCancelled`
  - `Return_SendsReturnRecorded`
  - `Register_SendsWelcome_WithStorefrontConfirmLink` (the link host is `Email:CustomerConfirmUrl`, never the API)
  - `ConfirmEmail_WithCodeFromLink_Succeeds`
  - `ForgotPassword_Staff_UsesStaffResetUrl`
  - `ForgotPassword_UnconfirmedCustomer_SendsNothing`
  - `ForgotPassword_ConfirmedCustomer_UsesCustomerResetUrl`
  - `OrderEmails_LinkToStorefront_NotApi`
  - `TemplateEndpoints_RequireSettingsManage`
  - `TestSend_GoesToCaller`
- [ ] **2. Run.** Expected: FAIL. Then implement and add the migration.
- [ ] **3. Run** `dotnet test backend`. Expected: all pass.
- [ ] **4. Write failing UI tests** (they check Mailpit):
  - `edit_template_live_preview_updates`
  - `test_send_arrives_in_mailpit`
  - `disabled_template_sends_nothing` (place an order with OrderConfirmation off; Mailpit has no message to that address)
  - `order_confirmation_arrives_after_api_order`
- [ ] **5. Implement** the email-templates screens, matching `#email-templates/edit`. Run `test:e2e`. Expected: all pass. The handover tells the user to open http://localhost:8025 for dev emails.
- [ ] **6. Write the handover** `M8.7-emails.md`, then commit `feat(m8.7): transactional emails` and tag `m8.7`.

---

### Task M9: Deployment, CI, docs and v1.0.0

**Spec:** §7.1 (FORKING, CHANGELOG), §7.4 (STOREFRONT.md), §7.6.

**Files:**
- Create: `infra/main.bicep`, `infra/main.parameters.example.json`, `.github/workflows/api.yml`, `.github/workflows/admin-e2e.yml`, `scripts/smoke.sh`
- Create: `docs/STOREFRONT.md`, `FORKING.md`, `CHANGELOG.md`
- Modify: `README.md`

**Interfaces:**
- Produces:
  - **`main.bicep`** takes params `storeName`, `location`, `pgAdminPassword` (secure), `apiKey` (secure), `image`, `ownerEmail`, `ownerPassword` (secure), `preset`, `storeSettings` (object: name, legalName, address, gstin, stateCode, paymentMethods, upiId, upiPayee), `smtp` (secure object: host, port, user, password, from) and `resetUrls`. It creates, in one resource group:
    - Log Analytics;
    - ACA environment (Consumption);
    - PostgreSQL Flexible Server B1ms v17 with database `ecom`, and server parameter `azure.extensions = PG_TRGM,CITEXT` (M5 search needs pg_trgm; M2 product type names use citext);
    - a storage account with public-read container `images`; the Container App sets `Blob__Container=images` and `Blob__PublicBaseUrl` (the container's public base URL), since `UploadEndpoints` defaults to `media` and refuses uploads without a public base URL (final review m-8);
    - the Container App: ingress 8080, `/health` probes, 0–3 replicas, everything secret as ACA secrets, and `Seed__DemoUsers=false`.
    
    Outputs: `apiUrl`.
  - **`api.yml`**, on push to `main`:
    1. `dotnet test backend`.
    2. Build and push `ghcr.io/<owner>/<repo>-api:<sha>`.
    3. Run the migration bundle against the store DB (connection string from a secret). The workflow adds a temporary Postgres firewall rule for the runner's IP (`az postgres flexible-server firewall-rule create`), and deletes it in an `always()` step.
    4. `az containerapp update --image`.
    5. `scripts/smoke.sh $API_URL $API_KEY`.
    
    Azure login uses OIDC (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`).
  - **`admin-e2e.yml`**, on PR: runs `pnpm --dir admin test:e2e`, which starts its own isolated stack.
  - **`smoke.sh`**: `/health` gives 200; `/store/settings` gives 401 without the key and 200 with it.

**Steps:**
- [ ] **1. Validate the Bicep.** `az bicep build --file infra/main.bicep` gives no errors.
- [ ] **2. Test the smoke script.** It prints `OK` against the dev compose and exits 1 with a wrong key.
- [ ] **3. Test the migration bundle.** It applies everything on an empty Postgres container, and a second run is a no-op.
- [ ] **4. Write the docs.**
  - `docs/STOREFRONT.md` covers the spec §7.4 contract, with examples:
    - client setup with the key and `X-Client-IP`;
    - listing with `productType` and `attr[...]` filters;
    - collections;
    - rendering the sanitised description;
    - saved addresses and `addressId` checkout;
    - quote with `stateCode` → order with `buyerGstin`;
    - guest order link with UPI link/QR and invoice/credit-note PDF links;
    - customer login cookies and the password-reset page that `Email:CustomerResetUrl` points to.
  - `FORKING.md`:
    - fork + upstream, presets, Bicep deploy, GitHub secrets;
    - Vercel admin project;
    - branding (link `admin/BRANDING.md`);
    - GST and UPI settings, SMTP settings;
    - the merge-upstream procedure.
  - `CHANGELOG.md` gets a `v1.0.0` entry.
- [ ] **5. Deploy to a real sandbox (needs the user's Azure + Vercel access; ask before running).** Run the Bicep with the `supplements` preset, push to trigger CI, deploy the admin to Vercel, then run `smoke.sh` plus Playwright `auth.spec.ts` against the deployed admin with `PLAYWRIGHT_SKIP_WEBSERVER=1`.
- [ ] **6. Write the handover** `M9-deploy.md` (URLs; secret names only), then commit `chore(m9): deploy, ci, docs` and tag `m9` and `v1.0.0`.

**Carried from the foundation review** (`.superpowers/sdd/2026-11-28-ecom-foundation/final-review.md`, triage table; line numbers at `a843954` plus the final-fix commits). Do these before the Bicep:
- [ ] #35 / I-2 pool sizing: the login row lock is gone (the hash no longer holds a connection), but Npgsql's default pool is 100 per replica and B1ms allows about 50 connections. Put `Maximum Pool Size=15` (3 replicas × 15 < 50, with headroom for the migration bundle and admin tools) in the connection-string secret in `infra/main.bicep`, and document it there.
- [ ] #5 repo root: no `.gitattributes`. Add `* text=auto eol=lf` (plus `*.png binary`, `*.pdf binary`) so Linux CI and Windows forks don't merge CRLF noise.
- [ ] #10 `FORKING.md` security notes: one line saying the Owner guard (`StaffEndpoints.cs:43,72`) protects only the Owner role: other roles (Manager, custom ones) are not guarded the same way, so give `staff.manage` only to people you would trust with them.
- [ ] #26 `admin/e2e/isolation.spec.ts:14` `client_ip_forwarded` reads the API log and can flake on log timing: poll the log until the line appears (bounded) before asserting, so it can gate PRs in `admin-e2e.yml`.
- [ ] #29 `docker-compose.yml:16,21` (and `docker-compose.e2e.yml`): pin the `azurite` and `mailpit` images to a version tag (or digest) for reproducible CI.
- [ ] #62 `AdminOrderEndpoints.cs:304`: an amount over `Checkout.MaxMoney` says "Enter an amount above 0". Split the message: `<= 0` keeps it, `> MaxMoney` says the limit.
- [ ] #66 `OrderManagementTests.cs:423` `ConcurrentPayments_OneWins_NoOverpayment` passes even when the two requests serialise. Add a deterministic two-DbContext xmin test (load the order in both, save one, the other must get 409 `concurrency`).
- [ ] #67 `admin/src/app/(admin)/orders/[number]/order-forms.tsx:275` `CopyButton` shows "Link copied" when `navigator.clipboard` is missing (an http LAN admin). Show it only after `writeText` resolves; otherwise say "Select the link to copy it".
- [ ] #69 `admin/e2e/payments.spec.ts`: add no-JavaScript variants of `cancel_with_deposit_requires_refund` (:9) and `overpayment_shows_balance_error_and_keeps_input` (:48), the highest-stakes no-JS money paths.
- [ ] #72 `admin/src/app/(admin)/orders/page.tsx:36`: an impossible date in `from`/`to` is dropped silently and shows "No orders match". Show a notice that the date was ignored.
- [ ] #76 `admin/e2e/dashboard.spec.ts:6` `dashboard_shows_low_stock_and_latest` can flake under parallel workers (other tests' orders push its order off "latest"). Find its order by number, or run the file serially, before `admin-e2e.yml` gates PRs.
- [ ] #79 `admin/src/app/(admin)/products/actions.ts:12`: the concurrency copy says "changed this stock" but the conflict can be a price; say "changed this product's variants". Also assert in `products.spec.ts` (`stale_stock_edit_shows_conflict_message`) that the typed value is kept.
- [ ] #83 `admin/src/app/(admin)/collections/collection-form.tsx`: Add, Move and Remove on the product list save at once and reload, so unsaved name/description edits are lost. Add one help line ("Save details before changing products").
- [ ] #84 `docs/handover/M4-collections.md` Known gaps: record that the product editor always posts `collectionIds` as the exact set (`products/actions.ts`, `collectionIds: d.collectionIds`), so a product added to a collection from the collection page while its editor is open is removed again when the editor saves (M345u #8).
- [ ] #88 reorder failures: verified already handled at `a843954` (`categories/actions.ts:37-40`, `product-types/actions.ts:60-65` and `collections/actions.ts:50-57` redirect with `withFailure`). Close after a no-JS check of the error flash.
- [ ] N-1 `backend/Ecom.Api/Data/Seed/Seeder.cs:50`: the first-boot gate (`ProductTypes.Any()`) re-applies the whole preset, with Active demo products, after an owner empties the catalog completely. Replace it with a first-boot marker row (e.g. a `SeedHistory` table keyed by preset name) before the Bicep deploys with a preset (`final-rereview.md`).
- [ ] N-2 `docs/handover/M3-products.md:58`: the note about wiping the dev catalog is wrong until N-1 lands; correct it with N-1.
- [ ] N-3 `backend/Ecom.Api/Auth/AuthSetup.cs:95`: the hard cast `(ConflictWatch)errors` turns every login into a 500 if a fork registers its own `IdentityErrorDescriber`. Use `as` with a null check (fall back to no retry), or document it in FORKING.md.
- [ ] N-4 `backend/Ecom.Api.Tests/PresetTests.cs:38-39,81`: the re-run assertions pass trivially now that the gate skips the second run. Make them exercise the per-key idempotency inside a first run, or drop them.

---

## After this plan

1. **First store and storefront:** fork `supplements-backend`, and write a separate plan for `supplements-storefront` against `docs/STOREFRONT.md` (customer reset page, saved addresses, UPI QR on the order page, invoice links).
2. **Cars and kitchen:** fork and deploy, each with its own storefront plan. The cars plan decides deposit vs enquiry, and whether it needs the GST margin scheme for used cars.
3. **Later (foundation):** a payment provider (webhook inserts `OrderPayment` rows), e-invoicing (IRN) above the turnover threshold, and credit notes for non-return price adjustments.
