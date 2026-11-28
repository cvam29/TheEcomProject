# Headless Ecom Foundation: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the reusable headless commerce engine: a .NET 10 API, its Next.js admin panel, and its infrastructure. It is delivered as 10 modules. Each module is built by one subagent, tested through the API and the UI, and finished with a written handover.

**Architecture:**
- **Backend:** one ASP.NET Core Minimal API project (`backend/Ecom.Api`) with feature folders and EF Core on PostgreSQL. Auth uses ASP.NET Core Identity, with permissions stored as role claims.
- **Admin:** a Next.js 16 app (`admin/`) that calls the API only from its server, using types generated from the OpenAPI doc.
- **Module shape:** every module is a vertical slice (API endpoints + admin screens + API tests + Playwright tests + handover).

**Tech Stack:**
- **API:** .NET 10, ASP.NET Core Minimal APIs, EF Core 10 + Npgsql, ASP.NET Core Identity, Azure.Storage.Blobs.
- **API tests:** xUnit, Microsoft.AspNetCore.Mvc.Testing, Testcontainers (PostgreSql, Azurite).
- **Admin:** Next.js 16, TypeScript, pnpm, Tailwind, shadcn/ui, openapi-typescript + openapi-fetch.
- **UI tests:** Playwright Test.
- **Infra:** Docker Compose, Bicep, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-28-ecom-foundation-design.md`. Executors read the spec section each module cites.

**Out of scope for this plan:** storefronts (separate repos and plans), store forks, payment provider, emails (spec §8 steps 7–9).

## Global Constraints

- **.NET:** `net10.0`. **Next.js:** 16.x. **Node:** 24 LTS or later. **PostgreSQL:** 17. **Package manager:** pnpm.
- **Structure:** one API project. No MediatR, no repository layer, no Clean Architecture projects, no `if (vertical == …)` in foundation code.
- **IDs:** `Guid` created with `Guid.CreateVersion7()`. Identity uses `IdentityUser<Guid>` / `IdentityRole<Guid>`.
- **Money:** `decimal` mapped to `numeric(12,2)`. One currency per store. Prices include tax.
- **API key:** every route except `/health` requires header `X-Api-Key` equal to config `Api:Key`. A missing or wrong key gets **401**.
- **Client IP:** taken from `X-Client-IP` only on key-authenticated requests. Rate-limiter partitions use it.
- **Admin routes:** everything under `/admin/*` requires an authenticated user with `IsStaff = true` and the endpoint's permission. Unauthenticated gets **401**; authenticated without permission or not staff gets **403**.
- **Errors:** ProblemDetails. Validation failures return **400**. Business-rule conflicts (stock, invalid status transition, discount rejected at order time) return **409** with a `code` extension (`out_of_stock`, `invalid_transition`, `discount_invalid`, `concurrency`).
- **Pagination:** lists accept `page` (1-based, default 1) and `pageSize` (default 20, max 100) and return `Paged<T>`.
- **Admin calls:** the admin never calls the API from the browser. API key and tokens stay on the Next.js server, and tokens live in httpOnly cookies.
- **Demo users:** `Seed:DemoUsers=true` exists **only** for dev and test. It defaults to `false`.

## Review Focus

These are inputs the spec implies but no feature list states. Each has a pinned test in the module that owns it.

1. **Two shoppers order the last unit (car, stock 1) at the same moment:** exactly one order succeeds, the other gets 409 `out_of_stock`/`concurrency`, and stock ends at 0, never −1. → M7 `PlaceOrder_LastUnit_Concurrent_OneWins`
2. **A permission is removed from a role, or a staff user is disabled, while they are logged in:** access is lost at the next token refresh, and a disabled user's refresh fails. → M1 `RevokedPermission_LostAfterRefresh`, `DisabledStaff_RefreshFails`
3. **A filter with a wrong type or an unknown attribute** (`attr[year]=abc`, `attr[nope]=x`) or a private attribute (`attr[vin]=…`): returns 400, never 500, and never leaks private attributes. → M5 `Products_BadAttrFilter_400`, `Products_PrivateAttr_NotFilterable_NotReturned`
4. **Cancelling twice, or cancelling a shipped order:** no double restock, and the invalid transition gets 409. → M8 `Cancel_Twice_RestocksOnce`, `Cancel_Shipped_409`
5. **A discount that is expired, used up, below its minimum subtotal or inactive:** the quote reports why, place-order gets 409 `discount_invalid`, and `UsedCount` never exceeds `MaxUses` under concurrency. → M6 `DiscountRules` tests, M7 `PlaceOrder_DiscountAtMaxUses_Concurrent`

---

## Module protocol (applies to every module)

- **Read first:** each subagent reads `docs/handover/` (all previous handovers), the spec sections its module cites, and its module below.
- **Test-first:** API tests are written first and run to fail, then the code is written and the tests run to pass. The same order applies to Playwright tests.
- **Done means all of these:**
  - All API tests pass: `dotnet test backend`.
  - All Playwright tests pass: `pnpm --dir admin test:e2e`.
  - The module's handover is written.
  - Work is committed and tagged `m<N>`.
- **Handover:** `docs/handover/M<N>-<slug>.md`, following `docs/handover/TEMPLATE.md` (created in M0). It must list:
  - endpoints added;
  - admin routes added;
  - entities and migrations added;
  - test counts (API / UI) with the exact commands;
  - deviations from this plan and why;
  - known gaps;
  - notes for the next module.
- **Review gate:** a fresh reviewer subagent checks the module against its tests, the spec and Global Constraints before the next module starts.
- **Order:** modules run **sequentially**, because they share `AppDbContext` and migrations. The order is M0 → M1 → … → M9.

**Running the stack for UI tests:**
- `docker compose up -d --build` runs postgres, azurite and the api on `:8080` with `Api__Key=dev-key` and `Seed__DemoUsers=true`.
- Playwright's `webServer` starts the admin on `:3001`.
- UI tests create data with unique suffixes (`Date.now()`), so no database reset is needed between runs.

**Demo users** (`Seed:DemoUsers=true`, password `Passw0rd!` for all):
- `owner@demo.local` (Owner)
- `manager@demo.local` (Manager)
- `staff@demo.local` (Staff)
- `customer@demo.local` (not staff)

---

### Task M0: Skeleton, test harnesses and handover template

**Spec:** §7.1, §7.2 (style, built-ins, API access, config), §7.6 local.

**Files:**
- Create: `.gitignore`, `docker-compose.yml`, `docs/handover/TEMPLATE.md`, `README.md`
- Create: `backend/Ecom.sln`, `backend/Ecom.Api/Ecom.Api.csproj`, `backend/Ecom.Api/Program.cs`, `backend/Dockerfile`
- Create: `backend/Ecom.Api/Common/Paged.cs`, `backend/Ecom.Api/Common/StoreOptions.cs`
- Create: `backend/Ecom.Api/Auth/ApiKeyMiddleware.cs`, `backend/Ecom.Api/Data/AppDbContext.cs`, `backend/Ecom.Api/Features/StoreSettings/StoreSettingsEndpoints.cs`
- Create: `backend/Ecom.Api.Tests/Ecom.Api.Tests.csproj`, `backend/Ecom.Api.Tests/ApiFactory.cs`, `backend/Ecom.Api.Tests/SkeletonTests.cs`
- Create: `admin/` (Next.js 16 app), `admin/src/lib/api.ts`, `admin/src/lib/schema.d.ts` (generated), `admin/playwright.config.ts`, `admin/e2e/helpers.ts`, `admin/e2e/skeleton.spec.ts`

**Interfaces:**
- Produces:
  - `record Paged<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize)`
  - `class StoreOptions { string Name; string Currency; decimal FlatShipping; decimal FreeShippingOver; string[] PaymentMethods }`, bound from section `Store`.
  - `AppDbContext : DbContext` (M1 changes the base class to an Identity context).
  - `GET /health` → 200 `"Healthy"`, no key required.
  - `GET /store/settings` → `{ name, currency, flatShipping, freeShippingOver, paymentMethods[] }`.
  - Test fixture `ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime`. It starts Postgres and Azurite containers, sets `Api:Key = ApiFactory.TestApiKey ("test-key")` and `Seed:DemoUsers=true`, and exposes `HttpClient Anonymous()` (key set, no user) and `HttpClient NoKey()`.
  - xUnit collection `[Collection("api")]` sharing one `ApiFactory`.
  - Admin: `admin/src/lib/api.ts` exports `api(): Client<paths>`, an openapi-fetch client with base URL `process.env.API_URL` and `X-Api-Key: process.env.API_KEY`. M1 adds the bearer token.
  - Script `pnpm --dir admin gen:api` runs `openapi-typescript http://localhost:8080/openapi/v1.json -o src/lib/schema.d.ts`. The API serves the OpenAPI doc with the key check bypassed in Development only.
  - Script `pnpm --dir admin test:e2e` runs Playwright.
  - `admin/e2e/helpers.ts` exports `uniq(prefix: string): string`. M1 adds `loginAs`.

**Steps:**
- [ ] **1. Initialise the repo and project.**
  - Run `git init`.
  - Add a `.gitignore` covering dotnet, node, `.next`, `playwright-report` and `.env*`.
  - Scaffold the solution and projects: `dotnet new web`, `dotnet new xunit`.
  - Scaffold the admin: `pnpm create next-app admin --ts --tailwind --app --src-dir --use-pnpm --yes`.
  - Init shadcn: `pnpm dlx shadcn@latest init -d`.
- [ ] **2. Write failing API tests** in `SkeletonTests.cs`:
  - `Health_NoKey_200`: `NoKey().GetAsync("/health")` → 200.
  - `StoreSettings_NoKey_401`: `NoKey().GetAsync("/store/settings")` → 401.
  - `StoreSettings_WrongKey_401`: header `X-Api-Key: nope` → 401.
  - `StoreSettings_WithKey_ReturnsConfig`: `Anonymous()` → 200. With `Store:Currency=INR` and `Store:PaymentMethods=COD,BankTransfer` set in the factory, the body has `currency=="INR"` and `paymentMethods==["COD","BankTransfer"]`.
- [ ] **3. Run** `dotnet test backend`. Expected: FAIL (routes missing).
- [ ] **4. Implement the pieces the tests need:**
  - `Program.cs`: OpenAPI, Scalar in Development, ProblemDetails, `AddValidation()`, health checks, `ApiKeyMiddleware` (skips `/health`, plus `/openapi/*` and `/scalar/*` in Development), and Npgsql `AppDbContext`.
  - `StoreSettingsEndpoints.Map(app)`.
  - `public partial class Program;`
- [ ] **5. Run** `dotnet test backend`. Expected: 4 passed.
- [ ] **6. Add Docker and compose.**
  - `backend/Dockerfile`: multi-stage, `mcr.microsoft.com/dotnet/sdk:10.0` → `mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled`, `USER app`, port 8080.
  - `docker-compose.yml`:
    - `postgres:17` with volume `pgdata`;
    - `mcr.microsoft.com/azure-storage/azurite`;
    - `api`, built from `backend/`, with env `ConnectionStrings__Db`, `Api__Key=dev-key`, `Seed__DemoUsers=true`, `Blob__ConnectionString=UseDevelopmentStorage=true;DevelopmentStorageProxyUri=http://azurite`, `Store__Name=Demo Store`, `Store__Currency=INR`, `Store__PaymentMethods=COD,BankTransfer`.
  - Verify: `docker compose up -d --build`, then `curl -s localhost:8080/health` prints `Healthy`.
- [ ] **7. Write a failing UI test.**
  - `e2e/skeleton.spec.ts`, `admin_home_shows_store_name`: visit `/`, expect text `Demo Store`.
  - `playwright.config.ts`: `baseURL http://localhost:3001`, `webServer { command: 'pnpm dev --port 3001', url: 'http://localhost:3001' }`, and a `globalSetup` that fails fast unless `GET http://localhost:8080/health` is 200.
  - Run `pnpm --dir admin test:e2e`. Expected: FAIL.
- [ ] **8. Make the UI test pass.**
  - Run `pnpm --dir admin gen:api`.
  - Make `admin/src/app/page.tsx` a server component that calls `api().GET("/store/settings")` and renders `name`.
  - `admin/.env.local.example` contains `API_URL=http://localhost:8080` and `API_KEY=dev-key`.
  - Run `pnpm --dir admin test:e2e`. Expected: 1 passed.
- [ ] **9. Write the handover template and M0 handover.**
  - `docs/handover/TEMPLATE.md` has the sections listed in Module protocol.
  - Then write `docs/handover/M0-skeleton.md`.
- [ ] **10. Commit and tag:** `git add -A && git commit -m "feat(m0): skeleton, api key, test harnesses" && git tag m0`.

---

### Task M1: Auth, permission RBAC, staff and roles

**Spec:** §7.2 Auth and RBAC (permission table is authoritative), §7.3.

**Files:**
- Create (backend): `Auth/Permissions.cs`, `Auth/AuthSetup.cs`, `Data/AppUser.cs`, `Data/Seed/Seeder.cs`
- Create (backend): `Features/Staff/StaffEndpoints.cs`, `Features/Staff/RoleEndpoints.cs`, `Features/Staff/MeEndpoints.cs`
- Modify: `Data/AppDbContext.cs` → `IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>, IDataProtectionKeyContext`
- Migration: `Init`
- Tests: `Ecom.Api.Tests/AuthTests.cs`, `Ecom.Api.Tests/StaffRoleTests.cs`
- Create (admin): `src/lib/session.ts`, `src/proxy.ts`, `src/app/login/page.tsx`, `src/app/(admin)/layout.tsx`
- Create (admin): `src/app/(admin)/staff/**`, `src/app/(admin)/roles/**`
- Tests (admin): `e2e/auth.spec.ts`, `e2e/rbac.spec.ts`

**Interfaces:**
- Consumes: `ApiFactory`, `api()` from M0.
- Produces:
  - `static class Permissions`:
    - constants `ProductsView="products.view"`, `ProductsManage="products.manage"`, `CategoriesView`, `CategoriesManage`, `DiscountsView`, `DiscountsManage`, `CustomersView`, `CustomersManage`, `OrdersView`, `OrdersManage`, `StaffManage="staff.manage"`, `SettingsManage="settings.manage"`;
    - `static readonly string[] All`;
    - `static IReadOnlyDictionary<string,string[]> DefaultRoles` (Owner/Manager/Staff, exactly per spec table).
  - `AppUser : IdentityUser<Guid>` with `FullName`, `Phone`, `IsStaff`, `IsBlocked`, `CreatedAt`.
  - `RouteGroupBuilder MapAdmin(this WebApplication app)`: returns the `/admin` group requiring an authenticated staff user. Endpoints add `.RequireAuthorization(Permissions.X)`.
  - Auth routes: `/auth/*` via `MapIdentityApi<AppUser>()`. Login returns `{ accessToken, refreshToken, expiresIn }`. Blocked users fail login and refresh.
  - `GET /admin/me` → `{ id, email, fullName, roles[], permissions[] }`.
  - Staff: `GET /admin/staff` (`Paged`), `POST /admin/staff {email, fullName, password, roles[]}`, `PUT /admin/staff/{id} {fullName, roles[], isBlocked}`.
  - Roles: `GET /admin/roles` → `[{id, name, permissions[]}]`, `POST /admin/roles {name, permissions[]}`, `PUT /admin/roles/{id}`, `DELETE /admin/roles/{id}` (409 if users are assigned; the Owner role can't be deleted or edited).
  - Test helper `Task<HttpClient> ApiFactory.ClientAs(string email)`: logs in a demo user (password `Passw0rd!`) and returns a client with key + bearer.
  - Admin:
    - `session.ts` exports `getSession()`, `setSession(tokens)`, `clearSession()`, using httpOnly cookie `admin_session`.
    - `api()` now adds the bearer token and on 401 retries once after `/auth/refresh`.
    - `requirePermission(p: string)` redirects to `/403`.
    - `can(me, p)`.
  - `e2e/helpers.ts`: `loginAs(page, email)`.

**Steps:**
- [ ] **1. Write failing API tests** in `AuthTests.cs` and `StaffRoleTests.cs`:
  - `Login_Owner_ReturnsTokens`
  - `AdminMe_NoToken_401`
  - `AdminMe_Customer_403`
  - `AdminMe_Owner_HasAllPermissions`: `permissions` set-equals `Permissions.All`.
  - `Staff_CannotListStaff_403`
  - `Manager_CannotCreateRole_403`
  - `Owner_CreatesRoleAndUser_UserGetsPermission`: create role `Catalog Editor` with `[products.manage]`, then a user with that role; their `/admin/me` permissions == `["products.manage"]`.
  - `RevokedPermission_LostAfterRefresh`: the user above; the Owner sets the role's permissions to `[]`; after `/auth/refresh`, `/admin/me` returns `permissions==[]`.
  - `DisabledStaff_RefreshFails`: the Owner sets `isBlocked=true`, so the user's `/auth/refresh` → 401 and login → 401.
  - `DeleteRole_WithUsers_409`
  - `OwnerRole_CannotBeEdited_409`
  - `Seeder_IsIdempotent`: run `Seeder.RunAsync` twice; role count is still 3 and there is 1 owner.
- [ ] **2. Run** `dotnet test backend --filter "AuthTests|StaffRoleTests"`. Expected: FAIL.
- [ ] **3. Implement the backend.**
  - **Identity setup:** `AddIdentityApiEndpoints<AppUser>().AddRoles<IdentityRole<Guid>>().AddEntityFrameworkStores<AppDbContext>()`.
  - **Data protection:** `AddDataProtection().PersistKeysToDbContext<AppDbContext>()`.
  - **Policies:** one per permission, registered in a loop with `policy.RequireClaim("permission", p)`.
  - **Staff check:** a `"staff"` requirement that reads the `IsStaff` claim, added by a custom `UserClaimsPrincipalFactory`.
  - **Blocked users:** enforced in an `OnValidatePrincipal`-equivalent check. Use `SecurityStampValidator` options plus a `SignInManager.CanSignInAsync` override that returns false when `IsBlocked`, so login and refresh both fail.
  - **Security stamps:** changing a role's permissions calls `UserManager.UpdateSecurityStampAsync` for its users, so refresh rebuilds their claims.
  - **Seeder:** `Seeder.RunAsync(IServiceProvider)` runs on startup after `Database.MigrateAsync()` in Development/Test. Production migrates via a bundle in M9 but still runs the seeder.
  - **Migration:** `dotnet ef migrations add Init`.
- [ ] **4. Run** the M1 API tests. Expected: all pass. Then run `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `auth.spec.ts`:
    - `login_redirects_to_dashboard`
    - `wrong_password_shows_error`
    - `logged_out_user_redirected_to_login` (visit `/staff` → URL `/login`)
    - `logout_clears_session`
  - `rbac.spec.ts`:
    - `owner_creates_role_and_staff_member`: through the UI, create a `uniq('Editor')` role with only "Products: manage", then a `uniq('ed')+'@demo.local'` user with it; log in as that user; the nav shows "Products" and **not** "Staff" or "Roles".
    - `staff_user_visiting_roles_sees_403_page`
  - Run `pnpm --dir admin test:e2e`. Expected: FAIL.
- [ ] **6. Implement the admin.**
  - **Login:** a server action posting to `/auth/login`.
  - **Route guard:** `proxy.ts` redirects to `/login` when there is no session cookie.
  - **Layout:** the `(admin)` layout fetches `/admin/me` and renders nav items filtered by `can()`.
  - **Staff screens:** list, create and edit, with role multiselect and a blocked toggle.
  - **Roles screens:** list, create and edit, with a permission checklist grouped by area.
  - **`/403`** page.
  - **Nav:** includes placeholders for later modules (Products, Categories, Attributes, Inventory, Discounts, Orders, Customers, Dashboard), each hidden by permission.
- [ ] **7. Run** `pnpm --dir admin test:e2e`. Expected: all pass.
- [ ] **8. Write the handover** `docs/handover/M1-auth-rbac.md`, then commit `feat(m1): auth + permission RBAC` and tag `m1`.

---

### Task M2: Categories, attribute definitions and vertical presets

**Spec:** §7.2 data model (Category, AttributeDefinition), seeding; §7.5.

**Files:**
- Create (backend): `Data/Category.cs`, `Data/AttributeDefinition.cs`, `Features/Catalog/CategoryEndpoints.cs`, `Features/Catalog/AttributeEndpoints.cs`
- Create (presets): `/presets/supplements.json`, `/presets/cars.json`, `/presets/kitchen.json`
- Modify: `Data/Seed/Seeder.cs` (preset loader)
- Migration: `Catalog1`
- Tests: `CategoryTests.cs`, `AttributeTests.cs`, `PresetTests.cs`
- Create (admin): `src/app/(admin)/categories/**`, `src/app/(admin)/attributes/**`; tests `e2e/categories.spec.ts`, `e2e/attributes.spec.ts`

**Interfaces:**
- Consumes: `MapAdmin`, `Permissions`, `ClientAs`.
- Produces:
  - `enum AttributeType { Text, Number, Select, Bool }`.
  - `AttributeDefinition { Guid Id; string Key; string Label; AttributeType Type; string[] Options; bool IsFilterable; bool IsPublic; int SortOrder }`. `Key` is unique and matches `^[a-z][a-z0-9_]*$`.
  - `Category { Guid Id; Guid? ParentId; string Name; string Slug; string? Description; string? ImageUrl; int SortOrder; bool IsActive }`. `Slug` is unique and auto-generated from `Name` when omitted.
  - Categories:
    - `GET/POST /admin/categories` (view/manage);
    - `PUT/DELETE /admin/categories/{id}` (409 `in_use` if it has children; product check added in M3);
    - `POST /admin/categories/reorder {ids[]}`.
  - Attributes: `GET/POST /admin/attributes`, `PUT/DELETE /admin/attributes/{id}` (`settings.manage`).
  - Preset JSON shape: `{ "attributes": [AttributeDefinition], "categories": [{name, slug, children?}], "products": [] }`. M3 fills `products`.
  - Config `Seed:Preset` (`supplements|cars|kitchen|<empty>`). Seeding inserts only missing rows, keyed by `Key` / `Slug`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `CreateCategory_GeneratesSlug`: `"Whey Protein"` → `"whey-protein"`.
  - `CreateCategory_DuplicateSlug_400`
  - `ChildCategory_ParentMustExist_400`
  - `DeleteCategory_WithChildren_409`
  - `Reorder_SetsSortOrder`
  - `Staff_CanViewCategories_CannotCreate_403`
  - `CreateAttribute_InvalidKey_400` (`"Make Name"`)
  - `SelectAttribute_RequiresOptions_400`
  - `Manager_CanManageAttributes`
  - `Staff_CannotManageAttributes_403`
  - `Preset_Cars_SeedsAttributes`: a factory with `Seed:Preset=cars` has attribute keys ⊇ `make, model, year, km_driven, fuel, transmission, owners, registration_state, vin`, and `vin.IsPublic==false`.
  - `Preset_RunTwice_NoDuplicates`
- [ ] **2. Run** the tests. Expected: FAIL.
- [ ] **3. Implement the entities, endpoints and seeder,** plus three preset files with the attribute lists from spec §7.5 and 2–4 categories each. Then run `dotnet ef migrations add Catalog1`.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `create_category_and_child`: create parent and child; the child shows indented under the parent.
  - `reorder_categories_persists` (move up/down buttons, reload).
  - `create_select_attribute_with_options`
  - `staff_sees_categories_read_only` (no "New" button).
- [ ] **6. Implement the admin screens.** Categories: tree list, form, up/down reorder. Attributes: list and form, with an options editor shown only for Select. Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M2-categories-attributes.md`, then commit `feat(m2): categories, attributes, presets` and tag `m2`.

---

### Task M3: Products, variants and image uploads

**Spec:** §7.2 data model (Product, ProductVariant), Variants rule, uploads.

**Files:**
- Create (backend): `Data/Product.cs`, `Data/ProductVariant.cs`, `Features/Catalog/ProductEndpoints.cs`, `Features/Catalog/AttributeValidator.cs`, `Features/Uploads/UploadEndpoints.cs`
- Modify: `CategoryEndpoints.cs` (delete → 409 if products exist), `Seeder.cs` (preset products)
- Migration: `Products`
- Tests: `ProductTests.cs`, `UploadTests.cs`
- Create (admin): `src/app/(admin)/products/**` (list, new, `[id]` edit); test `e2e/products.spec.ts`

**Interfaces:**
- Consumes: Category, AttributeDefinition.
- Produces:
  - `enum ProductStatus { Draft, Active, Archived }`.
  - `Product { Guid Id; Guid CategoryId; string Name; string Slug; string? Description; ProductStatus Status; JsonObject Attributes; List<string> Images; string? HsnCode; decimal GstRate; DateTimeOffset CreatedAt, UpdatedAt; List<ProductVariant> Variants }`. `Attributes` is `jsonb` with a GIN index.
  - GST fields (spec §7.7):
    - `HsnCode` must be 4–8 digits.
    - `GstRate` must be one of `TaxOptions.GstRates` (config `Tax:GstRates`, default `0,5,18,40`).
    - Both are **required when `Store:Gstin` is set**. When the store has no GSTIN they are optional, and `GstRate` defaults to 0.
    - `class TaxOptions { decimal[] GstRates }` is bound from section `Tax` and split from CSV, like `PaymentMethods`.
  - `ProductVariant { Guid Id; Guid ProductId; string Sku; string Name; JsonObject Options; decimal Price; decimal? CompareAtPrice; int Stock; bool TrackInventory = true; int LowStockThreshold = 5; uint Version }`. `Version` maps to `xmin` with `IsRowVersion()`.
  - `static IReadOnlyList<string> AttributeValidator.Validate(JsonObject attrs, IReadOnlyList<AttributeDefinition> defs)` returns error messages. Unknown key, wrong type, or a Select value not in `Options` is an error.
  - Products:
    - `GET /admin/products?q=&categoryId=&status=&page=`
    - `GET /admin/products/{id}`
    - `POST /admin/products`: body `{categoryId, name, slug?, description?, status, attributes, images[], variants[{sku, name, options, price, compareAtPrice?, stock, trackInventory, lowStockThreshold}]}`, at least one variant.
    - `PUT /admin/products/{id}`: same body. Variants carry an `id` when they already exist; ones left out are deleted, but only if no order lines reference them (otherwise 409, checked from M7 onwards).
    - `POST /admin/products/bulk-status {ids[], status}`
  - **On create**, initial stock is written directly to `Stock`. M4 changes this path to write an `Initial` movement.
  - **On PUT**, `stock` is **ignored** for existing variants (stock changes go through M4 inventory). It is accepted only for new variants.
  - Uploads: `POST /admin/uploads` (multipart `file`, `products.manage`; jpeg/png/webp; ≤ 5 MB, otherwise 400) → `{ url }`. Blob name is `{guid}.{ext}` in container `Blob:Container`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `CreateProduct_WithTwoVariants_201`
  - `CreateProduct_NoVariants_400`
  - `CreateProduct_DuplicateSku_400`
  - `CreateProduct_UnknownAttribute_400` (with `make` on the supplements preset)
  - `CreateProduct_SelectValueNotInOptions_400`
  - `CreateProduct_GstStore_MissingHsn_400`
  - `CreateProduct_GstRateNotAllowed_400` (rate 12 with default `0,5,18,40`)
  - `CreateProduct_NoGstinStore_HsnOptional_201`
  - `UpdateProduct_IgnoresStockOnExistingVariant`
  - `UpdateProduct_RemovesOmittedVariant`
  - `BulkArchive_SetsStatus`
  - `DeleteCategory_WithProducts_409`
  - `Staff_CannotCreateProduct_403`
  - `Upload_Png_ReturnsUrl_AndBlobExists`
  - `Upload_Exe_400`
  - `Upload_6MB_400`
  - `Preset_Supplements_SeedsDemoProducts` (`Seed:Preset=supplements` gives ≥ 3 products, each with ≥ 1 variant)
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement the endpoints and validator, and add demo products to each preset** (cars: 1 variant, stock 1). Run `dotnet ef migrations add Products`.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `create_product_with_variants_and_image`: fill name, pick category, fill attributes (form generated from definitions), add 2 variants, upload `e2e/fixtures/sample.png`, save; the list shows the product, and the edit page shows the image thumbnail.
  - `single_variant_product_shows_simple_stock_field`
  - `attribute_validation_error_is_shown` (API 400 messages rendered next to the form)
  - `archive_from_list`
- [ ] **6. Implement the admin:**
  - product list with search, status filter and bulk archive;
  - editor with dynamic attribute fields per `AttributeType`;
  - variant table, collapsed to simple price/SKU/stock fields when there is one variant;
  - image upload with server-action proxy to `/admin/uploads` and reorder.
  
  Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M3-products.md`, then commit `feat(m3): products, variants, uploads` and tag `m3`.

---

### Task M4: Inventory

**Spec:** §7.2 Inventory.

**Files:**
- Create (backend): `Data/InventoryMovement.cs`, `Features/Inventory/InventoryService.cs`, `Features/Inventory/InventoryEndpoints.cs`
- Modify: `ProductEndpoints.cs` (initial stock → `Initial` movement)
- Migration: `Inventory`
- Tests: `InventoryTests.cs`
- Create (admin): `src/app/(admin)/inventory/**`; test `e2e/inventory.spec.ts`

**Interfaces:**
- Consumes: ProductVariant (with `Version`).
- Produces:
  - `enum MovementReason { Initial, Order, Cancel, Adjustment, Restock }`.
  - `InventoryMovement { Guid Id; Guid VariantId; int Delta; MovementReason Reason; Guid? OrderId; Guid? UserId; string? Note; DateTimeOffset CreatedAt }`.
  - `static void InventoryService.Apply(AppDbContext db, ProductVariant v, int delta, MovementReason reason, Guid? orderId = null, Guid? userId = null, string? note = null)`:
    - mutates `v.Stock` and adds a movement;
    - throws `OutOfStockException(Guid variantId)` when `v.TrackInventory && v.Stock + delta < 0`;
    - does nothing to `Stock` when `!TrackInventory`, but still logs the movement;
    - the caller calls `SaveChangesAsync`;
    - concurrency is guarded by `xmin`, so the caller maps `DbUpdateConcurrencyException` to 409 `concurrency`.
  - `static string Availability(ProductVariant v)` → `"InStock" | "Low" | "OutOfStock"`. Not tracked → `InStock`; `Stock <= 0` → `OutOfStock`; `Stock <= LowStockThreshold` → `Low`.
  - Inventory endpoints:
    - `GET /admin/inventory?q=&filter=all|low|out&page=` → `Paged<{variantId, productId, productName, variantName, sku, stock, trackInventory, lowStockThreshold, availability}>`;
    - `POST /admin/inventory/{variantId}/adjust {delta, reason: "Adjustment"|"Restock", note}` (`products.manage`, `delta != 0`, note required for Adjustment);
    - `GET /admin/inventory/{variantId}/movements?page=`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `CreateProduct_WritesInitialMovement`
  - `Adjust_Positive_IncreasesStock_AndLogsUser`
  - `Adjust_BelowZero_409_out_of_stock`
  - `Adjust_ZeroDelta_400`
  - `Adjustment_WithoutNote_400`
  - `Untracked_AdjustDoesNotChangeStock_ButLogs`
  - `LowFilter_ReturnsOnlyLowVariants`
  - `Availability_Rules` (theory: `(tracked, stock, threshold) → expected` for `(true,0,5)→OutOfStock`, `(true,5,5)→Low`, `(true,6,5)→InStock`, `(false,0,5)→InStock`)
  - `ConcurrentAdjust_StaleVersion_409_concurrency`: load the variant in two contexts; both apply −1; the second `SaveChanges` → `DbUpdateConcurrencyException`. Test via `InventoryService` directly.
  - `Staff_CannotAdjust_403`
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement the service, endpoints and migration.** `InventoryService` is the only code that changes `Stock` from here on.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `restock_increases_stock_and_shows_history`
  - `low_filter_lists_low_items`
  - `negative_adjust_beyond_stock_shows_error`
- [ ] **6. Implement the admin.** The inventory list has filter tabs, an inline Adjust dialog (delta, reason, note) and a history drawer. The product editor shows stock read-only for existing variants, with a link to inventory. Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M4-inventory.md`, then commit `feat(m4): inventory with movement log` and tag `m4`.

---

### Task M5: Public catalog API

**Spec:** §7.2 API surface (Storefront catalog), §7.4.

**Files:**
- Create (backend): `Features/Catalog/StoreCatalogEndpoints.cs`, `Features/Catalog/AttributeFilter.cs`
- Modify: `Program.cs` (rate limiter)
- Migration: `CatalogSearch` (enables `pg_trgm` and adds a trigram index on `Product.Name`)
- Tests: `StoreCatalogTests.cs`
- Admin test: `e2e/catalog-visibility.spec.ts`

**Interfaces:**
- Consumes: Category, AttributeDefinition, Product, `InventoryService.Availability`.
- Produces:
  - `GET /store/categories`: active categories as a tree `[{id, name, slug, children[]}]`.
  - `GET /store/attributes`: only `IsPublic && IsFilterable`, as `[{key, label, type, options[]}]`.
  - `GET /store/products?category={slug}&q=&minPrice=&maxPrice=&sort=newest|price_asc|price_desc|name&page=&pageSize=&attr[key]=value`:
    - returns `Paged<{id, slug, name, image, priceFrom, compareAtPrice, availability, attributes}>`, **Active only**;
    - `attributes` contains public keys only;
    - `category` includes descendant categories;
    - `priceFrom` is the minimum variant price.
  - Filter semantics: Select/Text/Bool use equality; Number accepts `attr[year]=2018..2021` (inclusive range, either end optional) or an exact value; repeated keys mean OR within a key, AND across keys.
  - `static Result<IQueryable<Product>> AttributeFilter.Apply(IQueryable<Product> q, IDictionary<string,string[]> attrs, IReadOnlyList<AttributeDefinition> publicFilterableDefs)` → 400 errors for unknown, non-public or non-filterable keys and unparsable numbers. It uses jsonb `@>` for equality and `(Attributes->>key)::numeric` for ranges.
  - `GET /store/products/{slug}` → `{id, slug, name, description, images[], category{name,slug}, attributes (public only, labelled: [{key,label,value}]), variants[{id, name, options, price, compareAtPrice, availability}]}`. Returns 404 if not Active.
  - Rate limiter: fixed window of 120 requests/minute per `X-Client-IP` on the `/store/*` and `/auth/*` groups, falling back to the connection IP when the header is absent. Returns 429.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Products_OnlyActive`
  - `Products_CategoryIncludesDescendants`
  - `Products_Search_q_MatchesNameCaseInsensitive`
  - `Products_PriceRange`
  - `Products_AttrEquality` (cars `make=Toyota`)
  - `Products_AttrNumberRange` (`year=2018..2020`)
  - `Products_AttrMultiValue_OR` (`fuel=Petrol&attr[fuel]=Diesel`)
  - `Products_BadAttrFilter_400` (`year=abc`, `nope=x`)
  - `Products_PrivateAttr_NotFilterable_NotReturned` (`attr[vin]=…` → 400, and no product payload contains `vin`)
  - `Products_SortPriceAsc`
  - `ProductBySlug_Draft_404`
  - `ProductBySlug_VariantAvailability`
  - `StoreAttributes_ExcludesPrivate`
  - `RateLimit_SameClientIp_429_DifferentIp_OK` (factory override: limit 3/min)
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement the endpoints, filter and rate limiter,** then run `dotnet ef migrations add CatalogSearch`.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write a failing UI test.** `catalog-visibility.spec.ts`, `archiving_in_admin_hides_from_store_api`:
  - create an Active product in the admin UI;
  - `request.get('http://localhost:8080/store/products/<slug>', {headers:{'X-Api-Key':'dev-key'}})` → 200;
  - archive it in the admin UI;
  - the same request → 404.
- [ ] **6. Run** `test:e2e`. Expected: all pass. *(No new admin screens; the UI half of this module proves admin actions reach the public API.)*
- [ ] **7. Write the handover** `M5-public-catalog.md`, then commit `feat(m5): public catalog api` and tag `m5`.

---

### Task M6: Discounts

**Spec:** §7.2 Discount entity, Discounts rule.

**Files:**
- Create (backend): `Data/Discount.cs`, `Features/Discounts/DiscountRules.cs`, `Features/Discounts/DiscountEndpoints.cs`
- Migration: `Discounts`
- Tests: `DiscountRulesTests.cs` (unit), `DiscountEndpointTests.cs`
- Create (admin): `src/app/(admin)/discounts/**`; test `e2e/discounts.spec.ts`

**Interfaces:**
- Produces:
  - `enum DiscountType { Percent, Fixed }`.
  - `Discount { Guid Id; string Code; DiscountType Type; decimal Value; decimal? MinSubtotal; DateTimeOffset? StartsAt, EndsAt; int? MaxUses; int UsedCount; bool IsActive; uint Version (xmin) }`.
  - `Code` is stored upper-case with a unique index.
  - `record DiscountResult(bool Valid, decimal Amount, string? Error)`. `Error` is one of `"not_found"|"inactive"|"not_started"|"expired"|"used_up"|"min_subtotal"`.
  - `static DiscountResult DiscountRules.Evaluate(Discount? d, decimal subtotal, DateTimeOffset now)`:
    - Percent: `Amount = round(subtotal * Value / 100, 2, AwayFromZero)`;
    - Fixed: `Amount = min(Value, subtotal)`;
    - checks run in the order listed for `Error`.
  - Endpoints: `GET/POST /admin/discounts`, `PUT/DELETE /admin/discounts/{id}` (`discounts.view`/`.manage`). Delete gets 409 when `UsedCount > 0`; deactivate instead.
  - Validation: `Value > 0`, Percent `Value <= 100`, `EndsAt > StartsAt`.

**Steps:**
- [ ] **1. Write failing tests.**
  - `DiscountRulesTests` (theories):
    - `null → not_found`
    - `inactive`
    - `future StartsAt → not_started`
    - `past EndsAt → expired`
    - `UsedCount==MaxUses → used_up`
    - `subtotal < MinSubtotal → min_subtotal`
    - `10% of 999.99 → 100.00`
    - `Fixed 500 on subtotal 300 → 300`
  - `DiscountEndpointTests`:
    - `Create_LowercaseCode_StoredUpper`
    - `Create_DuplicateCode_CaseInsensitive_400`
    - `Percent_Over100_400`
    - `Delete_Used_409`
    - `Staff_CannotView_403`
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement, then add the migration.**
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `create_percent_discount_with_window`
  - `percent_over_100_shows_error`
  - `deactivate_discount`
  - `staff_cannot_see_discounts_nav`
- [ ] **6. Implement the admin** (list with status badges active/scheduled/expired/used up, and a form using `<input type="datetime-local">`). Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M6-discounts.md`, then commit `feat(m6): discounts` and tag `m6`.

---

### Task M7: Checkout, orders (public) and customer accounts

**Spec:** §7.2 Orders and payment, Guest checkout, Pricing, Shipping, API surface (storefront orders).

**Files:**
- Create (backend): `Data/Order.cs`, `Data/OrderLine.cs`, `Features/Orders/Checkout.cs`, `Features/Orders/StoreOrderEndpoints.cs`
- Migration: `Orders`
- Tests: `CheckoutTests.cs`, `PlaceOrderTests.cs`, `CustomerOrderTests.cs`
- Create (admin): `src/app/(admin)/orders/page.tsx` (read-only list for this module); test `e2e/orders-visible.spec.ts`

**Interfaces:**
- Consumes: `InventoryService.Apply`, `DiscountRules.Evaluate`, `StoreOptions`, `Availability`.
- Produces:
  - Enums: `OrderStatus { Pending, Confirmed, Shipped, Delivered, Cancelled }`, `PaymentStatus { Unpaid, PartiallyPaid, Paid, Refunded }`.
  - `Order`: fields per spec §7.2 plus GST fields (§7.7): `BuyerGstin?`, `PlaceOfSupply` (2-digit GST state code), `TaxableTotal`, `CgstTotal`, `SgstTotal`, `IgstTotal`.
    - `Number` is unique and human-readable (format is the builder's call).
    - `AccessToken` is 32 random bytes, base64url.
    - `ShippingAddress` is `jsonb` `{name, phone, line1, line2?, city, stateCode, postalCode, country}`. `stateCode` must be a valid GST state code from `Data/IndianStates.cs`, a static list of 2-digit code + name (400 otherwise).
  - `OrderLine`: snapshot fields per spec, plus `HsnCode?`, `GstRate`, `TaxableValue`, `Cgst`, `Sgst`, `Igst`.
  - `static LineTax GstCalculator.ForLine(decimal lineTotalInclTax, decimal rate, bool intraState)` (algorithm below) → `record LineTax(decimal Taxable, decimal Cgst, decimal Sgst, decimal Igst)`:
    - `Taxable = round(line / (1 + rate/100), 2, AwayFromZero)` and `Tax = line - Taxable`.
    - Intra-state: `Cgst = round(Tax/2, 2, AwayFromZero)` and `Sgst = Tax - Cgst`.
    - Inter-state: `Igst = Tax`.
    - Intra-state means `PlaceOfSupply == Store:StateCode`.
    - The order-level discount is spread across lines in proportion to line totals **before** tax is computed. Rounding remainders go to the last line, so line totals sum exactly to `Subtotal - DiscountTotal`.
    - Shipping is taxed at the highest line rate as its own `Shipping` line with SAC `9965`.
    - When `Store:Gstin` is empty, all tax fields are 0 and `Taxable = line`.
  - `POST /store/orders` and `POST /store/checkout/quote` accept an optional `buyerGstin` (15-char GSTIN format check, 400 if invalid). The quote returns the tax breakdown (`taxableTotal, cgstTotal, sgstTotal, igstTotal`) once an address `stateCode` is supplied.
  - `record QuoteLine(Guid VariantId, int Qty)`.
  - `record QuoteRequest(List<QuoteLine> Lines, string? DiscountCode)`.
  - `record Quote(List<QuotedLine> Lines, decimal Subtotal, string? DiscountCode, decimal DiscountTotal, string? DiscountError, decimal ShippingTotal, decimal Total, List<LineError> Errors)`:
    - `QuotedLine(Guid VariantId, string ProductName, string VariantName, string Sku, decimal UnitPrice, int Qty, decimal LineTotal, string Availability)`;
    - `LineError(Guid VariantId, string Code)`, where Code is `"not_found"|"inactive"|"out_of_stock"|"insufficient_stock"`.
  - Shipping: `ShippingTotal = Subtotal - DiscountTotal >= FreeShippingOver ? 0 : FlatShipping`. A `FreeShippingOver` of 0 disables free shipping.
  - `static Task<Quote> Checkout.QuoteAsync(AppDbContext db, QuoteRequest req, StoreOptions opts, DateTimeOffset now)`.
  - `POST /store/checkout/quote` → `Quote`. Always 200, with errors inside.
  - `POST /store/orders {lines, email, address, paymentMethod, discountCode?}`:
    - optional customer bearer;
    - one transaction: requote, then 409 if any line error (`out_of_stock`) or a discount error when a code was given (`discount_invalid`);
    - `paymentMethod` must be in `StoreOptions.PaymentMethods` (400);
    - `InventoryService.Apply(-qty, Order)` per line;
    - `discount.UsedCount++`;
    - save; `DbUpdateConcurrencyException` → 409 `concurrency`;
    - → 201 `{number, accessToken, total}`.
  - Order fields on create: `UserId` is the caller's id when authenticated, otherwise null (never looked up by email). Status `Pending`, PaymentStatus `Unpaid`, AmountPaid 0.
  - `GET /store/orders/{number}?token=` → order detail, or 404 when number or token is wrong (same response either way).
  - `GET /store/me/orders` (`Paged`) and `GET /store/me/orders/{number}`: customer bearer; another user's order → 404.
  - Admin (read-only in M7): `GET /admin/orders?q=&status=&paymentStatus=&from=&to=&page=` (`orders.view`). `q` matches number or email.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Quote_PricesFromServer_IgnoresNothingFromClient` (request contains only ids/qty; totals match DB prices)
  - `Quote_InsufficientStock_LineError`
  - `Quote_ArchivedProduct_LineError_inactive`
  - `Quote_FreeShippingThreshold` (theory around the threshold)
  - `Quote_InvalidDiscount_ReportsError_NoAmount`
  - `PlaceOrder_Guest_201_UserIdNull_StockDecremented_MovementLogged`
  - `PlaceOrder_GuestWithExistingCustomerEmail_NotLinkedToAccount`
  - `PlaceOrder_Authenticated_LinksUser`
  - `PlaceOrder_UnknownPaymentMethod_400`
  - `GstCalculator_Theory`:
    - `(1180, 18, intra) → taxable 1000.00, cgst 90.00, sgst 90.00`
    - `(1180, 18, inter) → igst 180.00`
    - `(999.99, 5, intra) → taxable 952.37, cgst 23.81, sgst 23.81`
    - `(100, 0, intra) → taxable 100, tax 0`
  - `PlaceOrder_IntraState_CgstSgst_Snapshotted` (address stateCode == Store:StateCode)
  - `PlaceOrder_InterState_Igst_Snapshotted`
  - `PlaceOrder_DiscountSpreadAcrossLines_TotalsReconcile` (sum of line taxable + tax == Total - Shipping portion; no 0.01 drift)
  - `PlaceOrder_InvalidStateCode_400`
  - `PlaceOrder_InvalidBuyerGstin_400`
  - `PlaceOrder_NoGstinStore_ZeroTax`
  - `PlaceOrder_OutOfStock_409_NoPartialWrites` (stock and movements unchanged)
  - `PlaceOrder_LastUnit_Concurrent_OneWins`: stock 1, 2 parallel orders → one 201, one 409, final stock 0.
  - `PlaceOrder_DiscountAtMaxUses_Concurrent`: `MaxUses=1`, 2 parallel orders with the code → exactly one succeeds with the discount, and `UsedCount==1`.
  - `GuestLookup_WrongToken_404`
  - `GuestLookup_CorrectToken_200`
  - `MeOrders_OnlyOwn`
  - `CustomerRegister_ThenOrder_AppearsInMeOrders`
  - `AdminOrders_SearchByEmail`
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement `Checkout`, the endpoints and the migration.** Concurrency comes from `xmin` on the variant and discount; there are no explicit locks.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write a failing UI test.** `orders-visible.spec.ts`, `api_placed_guest_order_appears_in_admin`:
  - place an order via `request.post('/store/orders')` with the `X-Api-Key` header and email `uniq('g')+'@demo.local'`;
  - log in as `staff@demo.local`;
  - the orders list search by that email shows 1 row with status Pending and payment Unpaid.
- [ ] **6. Implement the admin orders list** (table, search, status filters). Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M7-checkout-orders.md`, then commit `feat(m7): checkout and orders` and tag `m7`.

---

### Task M8: Order management, payment recording, customers and dashboard

**Spec:** §7.2 Orders and payment, Guest checkout (admin Customers), API surface (admin orders, customers, dashboard).

**Files:**
- Create (backend): `Features/Orders/OrderTransitions.cs`, `Features/Orders/AdminOrderEndpoints.cs`, `Features/Customers/CustomerEndpoints.cs`, `Features/Dashboard/DashboardEndpoints.cs`
- Tests: `OrderManagementTests.cs`, `CustomerTests.cs`, `DashboardTests.cs`
- Create (admin): `src/app/(admin)/orders/[number]/**`, `src/app/(admin)/customers/**`, `src/app/(admin)/page.tsx` (dashboard replaces M0 home)
- Admin tests: `e2e/order-flow.spec.ts`, `e2e/customers.spec.ts`, `e2e/dashboard.spec.ts`

**Interfaces:**
- Consumes: Order, `InventoryService.Apply`.
- Produces:
  - `static bool OrderTransitions.CanMove(OrderStatus from, OrderStatus to)`. Allowed:
    - `Pending→Confirmed`
    - `Pending→Cancelled`
    - `Confirmed→Shipped`
    - `Confirmed→Cancelled`
    - `Shipped→Delivered`
    
    Nothing else.
  - Order endpoints (`orders.manage` unless noted):
    - `GET /admin/orders/{number}` (`orders.view`): full detail, including lines, payment fields and notes.
    - `PATCH /admin/orders/{number}/status {status, note?}`: 409 `invalid_transition` when not allowed. `→Cancelled` restocks each line via `InventoryService.Apply(+qty, Cancel, orderId)`.
    - `POST /admin/orders/{number}/payment {method, amountPaid, reference?, note?}`:
      - sets the payment fields;
      - `PaymentStatus` = `Paid` if `amountPaid >= Total`, `PartiallyPaid` if `> 0`, else `Unpaid`;
      - `amountPaid < 0` or `> Total` → 400.
    - `POST /admin/orders/{number}/refund {note}`: requires PaymentStatus `Paid|PartiallyPaid` → `Refunded` (no restock; cancel separately).
  - **UPI payment method** (user-approved idea from YouPI-PG; **no YouPI code**, since that repo has no licence):
    - `UPI` is a valid entry in `Store:PaymentMethods` and needs config `Store:UpiId` (VPA) and `Store:UpiPayee`.
    - `static string UpiLink.For(Order o, StoreOptions s)` returns `upi://pay?pa={UpiId}&pn={UrlEncode(UpiPayee)}&am={amountDue:0.00}&cu=INR&tn={UrlEncode("Order " + Number)}`, where `amountDue = Total - AmountPaid`.
    - It is exposed as `upiLink` on the guest/me order detail and the admin order detail, only while the order uses UPI and `amountDue > 0`.
    - Staff still record the payment manually (bank app confirmation → `POST …/payment`). There is no automatic verification.
    - The admin order page renders the link as a QR code using a server-side QR library (e.g. `QRCoder` NuGet, MIT) so a customer at the counter can scan it.
    - `POST /admin/orders/{number}/notes {text}`: appends a timestamped line with the staff email to `Notes`.
  - Customers (non-staff users):
    - `GET /admin/customers?q=&page=` (`customers.view`) → `Paged<{id, email, fullName, phone, orderCount, totalSpent, isBlocked, createdAt}>`;
    - `GET /admin/customers/{id}` with their orders;
    - `PUT /admin/customers/{id}/blocked {isBlocked}` (`customers.manage`).
  - `GET /admin/dashboard` (any staff) → `{ ordersToday, revenue7d, revenue30d, pendingOrders, lowStock: [{variantId, productName, variantName, stock}] }`. Revenue = sum of `AmountPaid` on orders not `Cancelled`, by `CreatedAt`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Transitions_Table` (theory over all 25 pairs against the allowed set)
  - `Confirm_Ship_Deliver_HappyPath`
  - `Cancel_Pending_RestocksAndLogsCancelMovements`
  - `Cancel_Twice_RestocksOnce` (second → 409)
  - `Cancel_Shipped_409`
  - `RecordPayment_Partial_ThenFull` (deposit 50000 of 650000 → PartiallyPaid; then 650000 → Paid)
  - `RecordPayment_OverTotal_400`
  - `Refund_Unpaid_409`
  - `AddNote_AppendsWithStaffEmail`
  - `Staff_CanChangeStatus` (Staff has `orders.manage`)
  - `Customers_ExcludesStaff`
  - `Customers_TotalsMatchOrders`
  - `BlockCustomer_LoginFails`
  - `Staff_CannotBlockCustomer_403`
  - `Dashboard_CountsAndLowStock`
  - `UpiLink_Format` (exact string for a known order, amount due after partial payment, payee URL-encoded)
  - `OrderDetail_UpiLink_OnlyWhenUpiAndDue`
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement.**
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write failing UI tests:**
  - `order-flow.spec.ts` › `full_order_lifecycle`:
    1. Create a product with stock 3 in the UI.
    2. Place a guest order for qty 2 via the API.
    3. In the UI, inventory shows 1.
    4. Open the order and confirm it.
    5. Record a payment of the full total; the badge shows Paid.
    6. Ship, then deliver; the timeline shows all steps.
  - `order-flow.spec.ts` › `cancel_restocks`: order qty 2, cancel in the UI, inventory back to 3, cancel button now hidden.
  - `order-flow.spec.ts` › `partial_payment_shows_partially_paid`
  - `customers.spec.ts` › `registered_customer_listed_with_order_totals`
  - `customers.spec.ts` › `block_customer`
  - `dashboard.spec.ts` › `dashboard_shows_low_stock_item`
- [ ] **6. Implement the admin:**
  - order detail with lines, address, status actions (only allowed transitions rendered, using the same table mirrored in TS from `OrderTransitions`), a record-payment dialog, refund, notes and a timeline;
  - customer list and detail with a block toggle;
  - dashboard cards and a low-stock table.

  Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M8-order-management.md`, then commit `feat(m8): order management, customers, dashboard` and tag `m8`.

---

### Task M8.5: GST tax invoices (PDF)

**Spec:** §7.7.

**Files:**
- Create (backend): `Data/Invoice.cs`, `Data/InvoiceSequence.cs`, `Features/Invoices/InvoiceNumbering.cs`, `Features/Invoices/InvoicePdf.cs`, `Features/Invoices/InvoiceEndpoints.cs`
- Modify: `Features/Orders/AdminOrderEndpoints.cs` (the `→Shipped` transition issues the invoice in the same transaction)
- Migration: `Invoices`
- Tests: `InvoiceNumberingTests.cs`, `InvoiceTests.cs`
- Create (admin): "Download invoice" action on the order detail page; test `e2e/invoice.spec.ts`

**Interfaces:**
- Consumes: Order and OrderLine GST snapshot (M7), `OrderTransitions` (M8), `StoreOptions`.
- Produces:
  - `Invoice { Guid Id; Guid OrderId (unique); string Number (unique); DateOnly InvoiceDate; string FinancialYear; string Kind ("TaxInvoice"|"Receipt") }`. `Kind` is `Receipt` when `Store:Gstin` is empty.
  - `InvoiceSequence { string FinancialYear (PK); int Next }`.
  - `static Task<string> InvoiceNumbering.NextAsync(AppDbContext db, DateOnly date, string prefix)`:
    - FY runs 1 Apr–31 Mar, written `yy-yy` (e.g. `26-27`).
    - Format is `{prefix}{fy}-{seq:D6}`; prefix defaults to config `Tax:InvoicePrefix = "INV"` (giving `INV26-27-000123`).
    - Must be ≤ 16 characters (startup validation fails otherwise).
    - Gapless: it locks the FY row with `SELECT … FOR UPDATE` inside the caller's transaction, and a rollback consumes no number.
  - Issuing:
    - The `→Shipped` transition creates the invoice, dated when the shipment happens.
    - Exactly one invoice per order. A second Shipped attempt is already a 409 from the transition table.
    - Cancel is not possible after Shipped (M8 table), so no credit notes are needed in v1.
  - `static byte[] InvoicePdf.Render(Invoice inv, Order o, StoreOptions s)` uses **QuestPDF** (Community licence; set `QuestPDF.Settings.License = LicenseType.Community`). It lays out:
    - title "Tax invoice" or "Receipt";
    - supplier legal name, address, GSTIN and state;
    - invoice number and date;
    - recipient name and address, `BuyerGstin` if any, and place of supply (state name + code);
    - a line table: description, HSN, qty, unit price, taxable value, GST rate, then CGST/SGST **or** IGST columns;
    - a shipping line (SAC 9965);
    - totals: taxable, each tax, grand total, and grand total in words (Indian numbering, rupees and paise);
    - payment method, amount paid and balance;
    - footer "This is a computer-generated invoice."
  - Endpoints (each returns 404 if no invoice exists yet):
    - `GET /admin/orders/{number}/invoice.pdf` (`orders.view`)
    - `GET /store/orders/{number}/invoice.pdf?token=` (guest)
    - `GET /store/me/orders/{number}/invoice.pdf` (owner customer only)
  - All return `application/pdf` with `Content-Disposition: attachment; filename="{InvoiceNumber}.pdf"`.
  - New config: `Store:LegalName`, `Store:Address`, `Store:Gstin`, `Store:StateCode`, `Tax:InvoicePrefix`. Startup fails fast if `Store:Gstin` is set but its first two digits ≠ `Store:StateCode`.

**Steps:**
- [ ] **1. Write failing API tests:**
  - `Numbering_FyBoundary` (31 Mar 2027 → `INV26-27-…`, 1 Apr 2027 → `INV27-28-000001`)
  - `Numbering_Sequential_NoGaps`
  - `Numbering_Concurrent_20Parallel_UniqueAndContiguous`
  - `Numbering_RolledBackTransaction_DoesNotConsume`
  - `Ship_IssuesInvoice_Once`
  - `Invoice_NotShipped_404`
  - `AdminInvoicePdf_ReturnsPdf` (starts with `%PDF`, filename header = invoice number)
  - `GuestInvoicePdf_WrongToken_404`
  - `MeInvoicePdf_OtherCustomer_404`
  - `InvoicePdf_IntraState_ContainsCgstSgst` and `InvoicePdf_InterState_ContainsIgst` (extract text with a PDF text reader such as `UglyToad.PdfPig`, test-only dependency, and assert GSTINs, HSN, rate and totals appear)
  - `NoGstinStore_IssuesReceipt`
  - `AmountInWords_Theory` (`1180.50 → "One thousand one hundred eighty rupees and fifty paise only"`, `1500000 → "Fifteen lakh rupees only"`)
- [ ] **2. Run.** Expected: FAIL.
- [ ] **3. Implement** the numbering, PDF renderer, endpoints, issuing hook and migration.
- [ ] **4. Run** `dotnet test backend`. Expected: all pass.
- [ ] **5. Write a failing UI test.** `invoice.spec.ts` › `ship_order_then_download_invoice`:
  1. Place an order via the API.
  2. Confirm and ship it in the UI.
  3. The "Download invoice" button appears, and the download's filename matches `INV\d{2}-\d{2}-\d{6}\.pdf`.
  4. Before shipping, the button is absent.
- [ ] **6. Implement** the admin download button: a server route proxying the PDF, with no API key in the browser. Run `test:e2e`. Expected: all pass.
- [ ] **7. Write the handover** `M8.5-gst-invoices.md` (with a sample PDF in `docs/screens/m8.5/`), then commit `feat(m8.5): GST tax invoices` and tag `m8.5`.

---

### Task M9: Deployment, CI, docs and v1.0.0

**Spec:** §7.1 (FORKING, CHANGELOG), §7.4 (STOREFRONT.md), §7.6.

**Files:**
- Create: `infra/main.bicep`, `infra/main.parameters.example.json`, `.github/workflows/api.yml`, `.github/workflows/admin-e2e.yml`, `scripts/smoke.sh`
- Create: `docs/STOREFRONT.md`, `FORKING.md`, `CHANGELOG.md`
- Modify: `README.md`

**Interfaces:**
- Consumes: all endpoints and the demo-seed flag.
- Produces:
  - **`main.bicep`** takes params `storeName`, `location`, `pgAdminPassword` (secure), `apiKey` (secure), `image`, `ownerEmail`, `ownerPassword` (secure), `preset`. It creates, in one resource group:
    - Log Analytics;
    - ACA environment (Consumption);
    - PostgreSQL Flexible Server B1ms v17 with database `ecom` and "allow Azure services";
    - storage account with public-read container `images`;
    - Container App with ingress 8080, liveness/readiness on `/health`, min 0 / max 3 replicas, secrets for connection strings and the API key, and `Seed__DemoUsers=false`.
    
    Outputs: `apiUrl`.
  - **`api.yml`**, on push to `main`:
    1. `dotnet test backend`.
    2. Build and push `ghcr.io/<owner>/<repo>-api:<sha>`.
    3. `dotnet ef migrations bundle` and run it with the DB connection string from a GitHub secret.
    4. `az containerapp update --image`.
    5. `scripts/smoke.sh $API_URL $API_KEY`.
    
    Azure login uses `azure/login` with OIDC (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`).
  - **`admin-e2e.yml`**, on PR: runs `docker compose up -d --build`, then `pnpm --dir admin test:e2e`.
  - **`smoke.sh`**: `/health` gives 200; `/store/settings` without the key gives 401 and with the key gives 200. Exits non-zero on failure.

**Steps:**
- [ ] **1. Validate the Bicep.** Run `az bicep build --file infra/main.bicep`. Expected: no errors.
- [ ] **2. Test the smoke script locally.** Run `scripts/smoke.sh http://localhost:8080 dev-key` against compose. Expected: `OK`. Run it with a wrong key argument. Expected: exit 1.
- [ ] **3. Test the migration bundle locally.** Run `dotnet ef migrations bundle` against an empty Postgres container. Expected: it applies all migrations, and a second run is a no-op.
- [ ] **4. Write the docs.**
  - `docs/STOREFRONT.md` covers the spec §7.4 contract, with copy-paste examples:
    - an `openapi-fetch` client setup with the key and `X-Client-IP`;
    - product listing with `attr[...]` filters;
    - quote → order;
    - guest order link;
    - customer login cookie handling.
  - `FORKING.md` covers:
    - fork, then `git remote add upstream`;
    - setting `Seed__Preset`;
    - Bicep deploy;
    - GitHub secrets;
    - Vercel admin project (root `admin`, env `API_URL`, `API_KEY`);
    - the merge-upstream procedure, including the snapshot conflict rule from spec §7.1.
  - `CHANGELOG.md` gets a `v1.0.0` entry.
- [ ] **5. Deploy to a real sandbox (needs user's Azure + Vercel access; ask before running).**
  - Run `az deployment group create` with the `supplements` preset.
  - Push to trigger `api.yml`.
  - Deploy the admin to Vercel.
  - Run `smoke.sh` against `apiUrl`, then Playwright `auth.spec.ts` against the deployed admin (`BASE_URL=<vercel-url>`, using the owner from Bicep params) with `PLAYWRIGHT_SKIP_WEBSERVER=1`.
  - Expected: smoke OK, and the login test passes.
- [ ] **6. Write the handover** `M9-deploy.md`, including deployed URLs and the secrets list (names only). Then commit `chore(m9): deploy, ci, docs` and tag `m9` and `v1.0.0`.

---

## After this plan

1. **First store and storefront:** fork `supplements-backend` and write a separate plan for `supplements-storefront`, built against `docs/STOREFRONT.md` with its own API and Playwright tests.
2. **Cars and kitchen:** fork and deploy them, each with its own storefront plan. The cars plan decides deposit vs enquiry, and whether it needs the GST margin scheme for used cars (spec §10).
3. **Later (foundation):** credit notes for post-delivery refunds, and e-invoicing (IRN) once a store crosses the turnover threshold.
