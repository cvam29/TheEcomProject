# Headless Ecom Foundation: Design

**Date:** 2026-11-28
**Status:** Draft, awaiting approval. Builder check done.

## 1. Intent

Build **our own headless commerce engine**: a .NET API plus its admin panel. **No commercetools, Shopify or other commerce SaaS.**

It lives in one template repo. Each new store **forks the template and owns its copy outright**, with its own database and its own deployment, and changes the code however it needs.

**Storefronts are not part of the foundation.** Each store's storefront is a separate Next.js project, built for that store, that talks to that store's API through a documented contract.

The first three stores are **Supplements**, **Pre-owned Cars** and **Kitchen Crockery**.

## 2. Goals
- **Fast setup:** a new store backend runs (API, database, admin, deployed) by forking the template, picking a vertical preset, setting env vars and running one Bicep deployment.
- **Admin out of the box:** permission-based RBAC, products with inventory, categories, discounts, customers and orders.
- **Clear storefront contract:** a separately built Next.js storefront can integrate from the OpenAPI doc plus a short guide.
- **Easy to change per store.** Plain, obvious code beats extension points.
- **Clean upstream pulls:** pulling foundation fixes into a store (`git pull upstream`) stays low in conflicts.

## 3. Non-goals (v1)
- **Storefront code in the foundation.** Each store builds its own.
- **Multi-tenancy, cross-store admin, or shared infrastructure** between stores.
- **Shared packages** (no NuGet or npm publishing) and **plugin or extension systems.**
- **Third-party commerce platforms**, payment providers (payment is recorded on the order, provider later), carrier shipping, multi-currency, multi-warehouse, reviews, wishlists, server-side carts.
- **External tax engines.** GST is calculated in-house (§7.7). Credit notes, e-invoicing (IRN) and the used-car margin scheme are deferred.

## 4. Anti-goals (failure even if it works)
- Layers that make simple changes hard: Clean Architecture project sprawl, MediatR, repository wrappers over EF, generic CRUD frameworks.
- Store-specific `if (vertical == "cars")` branches inside foundation code.
- **An API that only one storefront could use.** The contract stays generic, driven by attributes and data.
- A foundation that only runs when deployed as a store. **The template must run and pass its tests on its own.**

## 5. Constraints
- **Backend:** .NET 10, ASP.NET Core, EF Core 10 + Npgsql, PostgreSQL.
- **Admin panel:** Next.js 16 (App Router), TypeScript, pnpm.
- **Containers:** Docker for local dev and API deployment.
- **Hosting:** API on Azure Container Apps (ACA); admin and storefronts on Vercel.

## 6. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A ✅ chosen** | **Template repo, one fork per store.** Fixes are pulled with `git pull upstream`. | Maximum freedom to modify, nothing abstract. Stores drift, and fixes are pulled per store. |
| B | Monorepo with a shared core project plus thin per-store projects | Core fixes reach every store at once, but customizing core behavior needs extension points, and a bad core change breaks all stores. |
| C | Core published as NuGet and npm packages | Clean versioning, but the most ceremony and the hardest to modify. |

**The user picked A** because ease of modification matters more than automatic fix propagation.

## 7. Design

### 7.1 Repos

```
ecom-foundation (template)            ← reusable, forked per store
  ├── fork → supplements-backend      (own DB, own Azure + Vercel deployment)
  ├── fork → cars-backend
  └── fork → kitchen-backend

supplements-storefront  ┐
cars-storefront         ├ separate Next.js repos, built per store, call their store's API
kitchen-storefront      ┘
```

Template layout:
```
/backend
  Ecom.Api/
    Program.cs
    Data/            AppDbContext, entities, Migrations/, Seed/
    Auth/            Permissions.cs, policy registration, API-key check
    Features/        Catalog/ Inventory/ Discounts/ Orders/ Customers/ Staff/ Uploads/ Dashboard/
    Store/           ← store-specific backend code lives here (empty in template)
  Ecom.Api.Tests/    WebApplicationFactory + Testcontainers Postgres
  Dockerfile
/admin               Next.js 16 admin panel (shadcn/ui), types generated from the API's OpenAPI doc
/presets/            supplements.json, cars.json, kitchen.json (attributes, categories, demo data)
/infra/main.bicep    everything one store's backend needs (see 7.6)
/docs/STOREFRONT.md  the storefront contract (7.4)
docker-compose.yml   postgres + api (+ admin via pnpm dev)
.github/workflows/   api.yml
FORKING.md           how to start a store and pull upstream changes
CHANGELOG.md
```

**Fork conventions** keep upstream merges small:
- New store-only backend code goes in `backend/Ecom.Api/Store/`. Foundation files *may* be edited when the store needs it, but each edit is a future merge conflict.
- Per-vertical product data goes in `Product.Attributes` (jsonb) first. It needs no schema change.
- New store tables go in a partial-class file, `Data/AppDbContext.Store.cs`, with their own migrations. When merging upstream, keep both sides of any `AppDbContextModelSnapshot` conflict. A follow-up `dotnet ef migrations add` must produce an empty migration.
- IDs are `Guid.CreateVersion7()`.
- The template is versioned with git tags and `CHANGELOG.md`. Stores merge tags.

### 7.2 Backend

**Style:** one ASP.NET Core project using Minimal APIs, organized as feature folders. It uses EF Core directly in handlers or small static service classes.

**Built-in pieces used:**

| Need | What's used |
|---|---|
| API docs | `Microsoft.AspNetCore.OpenApi`, published at `/openapi/v1.json`, with the Scalar UI in development |
| Request validation | Minimal API `AddValidation()` with DataAnnotations |
| Errors | ProblemDetails |
| Abuse protection | Rate limiter |
| Uptime checks | `/health` |

**API access:** the API is private to that store's own admin and storefront.
- Every request except `/health` must carry `X-Api-Key` (env `Api__Key`).
- The calling Next.js server forwards the shopper's IP in `X-Client-IP`. The API trusts it only on key-authenticated requests, and the rate limiter partitions by it.
- Bot and DDoS protection sits at the Vercel firewall.

**Auth and RBAC (built on ASP.NET Core Identity; no custom auth tables):**
- **Users:** one `AppUser` table for staff and customers, with an `IsStaff` flag.
- **Login:** `MapIdentityApi<AppUser>()` under `/auth` issues bearer and refresh tokens, for both staff (admin) and customers (storefront).
- **Permissions:** constants in `Auth/Permissions.cs`, stored as role claims (`type="permission"`) in Identity's `AspNetRoleClaims`.
- **Policies:** one authorization policy per permission, registered in a loop. Each endpoint calls `.RequireAuthorization(Permissions.ProductsManage)`.
- **Staff-only routes:** `/admin/*` additionally requires `IsStaff`.
- **Data Protection keys** are persisted to Postgres, so tokens survive replicas and restarts.
- **Seeded roles:** Owner, Manager and Staff, plus one Owner user from env vars. Owners create further roles in the admin.

| Permission | Owner | Manager | Staff |
|---|:-:|:-:|:-:|
| products.view / .manage (incl. inventory, uploads) | ✓/✓ | ✓/✓ | ✓/– |
| categories.view / .manage | ✓/✓ | ✓/✓ | ✓/– |
| discounts.view / .manage | ✓/✓ | ✓/✓ | –/– |
| customers.view / .manage | ✓/✓ | ✓/✓ | ✓/– |
| orders.view / .manage (incl. recording payments) | ✓/✓ | ✓/✓ | ✓/✓ |
| staff.manage | ✓ | – | – |
| settings.manage (attributes) | ✓ | ✓ | – |

**Data model:**

| Entity | Key fields |
|---|---|
| Category | Id, ParentId?, Name, Slug (unique), Description, ImageUrl, SortOrder, IsActive |
| Product | Id, CategoryId, Name, Slug (unique), Description, Status (Draft/Active/Archived), Attributes `jsonb` (GIN index), Images `jsonb` (URL list), CreatedAt, UpdatedAt |
| ProductVariant | Id, ProductId, Sku (unique), Name, Options `jsonb`, Price, CompareAtPrice?, Stock, TrackInventory (default true), LowStockThreshold, `xmin` concurrency |
| InventoryMovement | Id, VariantId, Delta (+/−), Reason (Initial/Order/Cancel/Adjustment/Restock), OrderId?, UserId?, Note, CreatedAt |
| AttributeDefinition | Key, Label, Type (Text/Number/Select/Bool), Options[], IsFilterable, IsPublic, SortOrder |
| Discount | Id, Code (unique, case-insensitive), Type (Percent/Fixed), Value, MinSubtotal?, StartsAt?, EndsAt?, MaxUses?, UsedCount, IsActive |
| AppUser | Identity fields + FullName, Phone, IsStaff, IsBlocked, CreatedAt |
| Order | Id, Number, UserId?, Email, AccessToken (random), Status, PaymentStatus, PaymentMethod, AmountPaid, PaymentRef?, Subtotal, DiscountCode?, DiscountTotal, ShippingTotal, Total, ShippingAddress `jsonb`, Notes, CreatedAt |
| OrderLine | OrderId, VariantId, snapshot of ProductName/VariantName/Sku/UnitPrice, Quantity, LineTotal |

**Rules:**
- **Variants:** every product has at least one variant. Carts and orders always reference a variant.
- **Money:** `numeric(12,2)`, one currency per store, prices include GST. Tax is calculated back from the price (§7.7).
- **Pricing:** the server always reprices. Storefronts never send prices.
- **Shipping:** a flat rate plus a free-shipping threshold, both from config.

**Inventory** (user requirement: products have inventory):
- **Where stock lives:** per variant. A simple product is a single variant, so its stock *is* the product's stock. The admin editor shows one Stock field when there is only one variant.
- **Audit trail:** every stock change writes an `InventoryMovement` in the same transaction (order placed, order cancelled, manual adjustment with note, restock). `Stock` is the current value and the movements are the history.
- **Placing an order** decrements stock and rejects quantities above what's available. The variant's `xmin` makes concurrent orders fail cleanly instead of overselling.
- **Unlimited stock:** `TrackInventory=false`, for made-to-order items.
- **Low stock:** `LowStockThreshold` feeds the dashboard's low-stock list.
- **Public availability:** the API exposes `InStock`, `Low` or `OutOfStock`, never raw counts.

**Orders and payment:**
- **Fulfilment status:** `Status` is `Pending → Confirmed → Shipped → Delivered`, plus `Cancelled`. Cancelling restocks the items.
- **Payment status:** `PaymentStatus` is `Unpaid → PartiallyPaid → Paid → Refunded`.
- **Transitions:** allowed transitions are a small table in code, and every change requires `orders.manage`.
- **Payment is recorded on the order only, with no provider (user decision).**
  - Checkout offers the methods in `Store__PaymentMethods` (e.g. `COD,BankTransfer`).
  - Staff record a payment by setting `PaymentMethod`, `AmountPaid`, `PaymentRef` and a note, which updates `PaymentStatus`.
  - A future provider webhook would set the same fields.
- **Unpaid orders** in `Pending` hold stock until staff cancel them. Add an auto-expiry job only if stuck orders become a real problem.
- **Discounts:** order-level only. They are validated in quote and in place-order, and `UsedCount` is incremented in the same transaction.

**Guest checkout:**
- An anonymous order stores the email with `UserId = null`. It is **never** attached to an existing account automatically.
- Guests view their order with `GET /store/orders/{number}?token={AccessToken}`.
- Once email confirmation exists, a customer with a confirmed email can claim guest orders sent to that email.
- Admin "Customers" lists registered customers. Guest orders are found through order search by email.

**API surface:**
```
Storefront (/store/*, API key, rate-limited)
GET  /store/settings              store name, currency, payment methods, shipping rules
GET  /store/categories
GET  /store/attributes            public filter definitions
GET  /store/products?category=&q=&minPrice=&maxPrice=&sort=&page=&pageSize=&attr[key]=value
GET  /store/products/{slug}
POST /store/checkout/quote        {lines[{variantId, qty}], discountCode?}
POST /store/orders                {lines[], email, address, paymentMethod, discountCode?}  (customer auth optional)
GET  /store/orders/{number}?token=   guest lookup
GET  /store/me/orders, /store/me/orders/{number}                                         (customer)
/auth/*                           Identity API (register, login, refresh, forgot/reset)

Admin (/admin/*, API key + staff + permission)
products, categories, attributes, discounts   CRUD
inventory   stock list (low/out filters), POST adjustment {delta, note}, movement history
customers   list/search, detail with orders, block/unblock
orders      list/filter (incl. email), detail, PATCH status, POST payment, notes
staff       list, create, assign roles, disable
roles       CRUD with permission checklist
uploads     POST image → Azure Blob, returns URL
dashboard   order count, revenue 7d/30d, low stock
me          current staff user + permissions
```

**Config (env vars):**
- `ConnectionStrings__Db`
- `Api__Key`
- `Store__Name`, `Store__Currency`, `Store__FlatShipping`, `Store__FreeShippingOver`, `Store__PaymentMethods` (`COD`, `BankTransfer`, `UPI`)
- `Store__UpiId`, `Store__UpiPayee` (when `UPI` is enabled)
- `Store__LegalName`, `Store__Address`, `Store__Gstin`, `Store__StateCode`, `Tax__GstRates` (default `0,5,18,40`), `Tax__InvoicePrefix` (default `INV`)
- `Blob__ConnectionString`, `Blob__Container`
- `Seed__Preset`, `Seed__AdminEmail`, `Seed__AdminPassword`

**Seeding** is idempotent and runs on startup. It creates the roles and the Owner user, then loads `/presets/{Seed__Preset}.json`.

### 7.3 Admin panel (`/admin`, part of the foundation)
- **Stack:** Next.js 16 with shadcn/ui and Tailwind. Types are generated from `/openapi/v1.json` using `openapi-typescript` + `openapi-fetch` (`pnpm gen:api`).
- **Calls stay on the server.** All API calls come from the Next.js server, which holds the API key and keeps the staff token in an httpOnly cookie. There is no CORS and no API URL in the browser.
- **Screens:** login, dashboard, products (variants, stock, images, attribute form built from definitions), inventory, categories, attributes, discounts, orders (with record-payment), customers, staff and roles.
- **Permissions:** the UI hides actions the user lacks permission for (from `/admin/me`). The API is the enforcer.

### 7.4 Storefront contract (`docs/STOREFRONT.md`; no storefront code in the foundation)
Any store's separately built Next.js storefront must do the following:
- **Server-only calls:** call the API only from its server (Server Components, Server Actions, Route Handlers), sending `X-Api-Key` and `X-Client-IP`.
- **Typed client:** generate types from the store API's `/openapi/v1.json`. `openapi-typescript` + `openapi-fetch` is recommended.
- **Customer sessions:** keep customer tokens from `/auth/*` in httpOnly cookies and send them as Bearer tokens.
- **Cart:** keep the cart client-side or in a cookie (`[{variantId, qty}]`), and reprice it through `/store/checkout/quote` before showing totals.
- **Filters:** build listing filters from `/store/attributes`, which keeps the storefront in step with each vertical's preset.
- **Guest orders:** after placing an order, show the guest order link (`/store/orders/{number}?token=…`).
- **Caching:** catalog pages can use time-based revalidation (e.g. 60s).

### 7.5 Vertical presets (seed data for the first three backends)

| | Supplements | Pre-owned cars | Kitchen crockery |
|---|---|---|---|
| Attributes | brand, goal, diet (veg/non-veg), servings, expiry | make, model, year, km driven, fuel, transmission, owners, registration state, VIN (`IsPublic=false`) | material, piece count, dishwasher-safe, microwave-safe, color |
| Variants | flavor × size | one variant, stock 1 | color / set size |
| Key filters | brand, goal, diet, price | make, model, year, km, fuel, price | material, price |

### 7.6 Local dev and deployment
- **Local:** `docker compose up` starts `postgres:17` and the API on `:8080`. `pnpm dev` in `/admin` starts the admin on `:3001`.
- **Dockerfile:** multi-stage, SDK 10 → `aspnet:10.0` chiseled image, runs as non-root.

**`infra/main.bicep`** sets up one store's backend in **its own resource group**, with no sharing between stores:
- PostgreSQL Flexible Server (Burstable B1ms) and its database.
- ACA environment (Consumption) and the Container App (ingress 8080, `/health` probe, 0–3 replicas, secrets).
- Storage account with a public-read image container.
- Log Analytics workspace.
- Images are stored in GitHub Container Registry (GHCR) to avoid a registry per store.

**CI** (`api.yml`, in each fork), on push to main:
1. Run tests.
2. Build and push the image.
3. Run the EF migration bundle against the store DB.
4. Run `az containerapp update`.

It authenticates with Azure OIDC federated credentials.

**Vercel:** each store has its own admin project (root `/admin` of its backend fork) and its own storefront project (its storefront repo).

### 7.7 GST and tax invoices (India) — user decision 2026-11-28

**Who this applies to:** the stores are in India and need GST tax invoices. A store with no `Store:Gstin` issues plain receipts and charges no tax lines, so the foundation still works without GST.

**Product tax data:** `Product.HsnCode` (4–8 digits) and `Product.GstRate`.
- Allowed rates come from config `Tax:GstRates`, so a change in the law is a config change.
- Both fields are required when the store has a GSTIN.

**Calculating tax:**
- Prices include GST. Each order line's taxable value is calculated back from its total (after its share of the order discount).
- Intra-state supply (shipping state == store state) splits the tax into CGST + SGST. Inter-state supply uses IGST.
- Shipping is a separate taxed line (SAC 9965) at the order's highest line rate.
- The full tax breakdown is saved on each order line and the order when the order is placed, so later rate changes never alter past orders.

**Addresses:** shipping addresses carry a GST state code. Checkout accepts an optional buyer GSTIN (B2B), which is printed on the invoice.

**When the invoice is issued:** automatically when the order moves to Shipped, i.e. when the goods leave.
- Numbers are gapless per financial year (Apr–Mar), formatted `{prefix}{yy-yy}-{000000}` (e.g. `INV26-27-000123`, max 16 characters).
- There is exactly one invoice per order. No order can be cancelled after shipping, so v1 needs no credit notes.

**The PDF** (QuestPDF, Community licence) contains:
- supplier legal name, address, GSTIN and state;
- invoice number and date;
- recipient and place of supply;
- per line: HSN, quantity, taxable value, rate, and CGST/SGST or IGST;
- totals, and the total in words in Indian numbering.

It can be downloaded from the admin, from the guest order link and from the customer's account.

**Deferred:** credit notes (refunds after delivery), e-invoicing/IRN (only above the turnover threshold), the GST margin scheme for used cars (decided in the cars fork).

**UPI payment method:**
- The order page shows a `upi://pay` link and QR code for the amount due, with the order number as the payment note.
- Staff confirm receipt in their bank app and record the payment in the admin. There is no automatic verification.
- The idea comes from YouPI-PG, but no code is reused, because that repo has no licence.

## 8. Build order
1. **Skeleton:** compose, `/health`, OpenAPI, API key check, CI builds the image.
2. **Auth and RBAC:** seeded Owner, permission policies, staff and roles endpoints, tests for 401 and 403.
3. **Catalog and inventory API:** CRUD, inventory movements and adjustments, uploads, public catalog with jsonb filters, presets and seeding.
4. **Orders, discounts and customers API:** quote, place order with stock decrement, status and payment recording, guest lookup, discount rules.
5. **Admin panel:** every screen in 7.3. Order management adds UPI links and QR codes.
5b. **GST tax invoices** (§7.7): issued on shipping, with PDF download.
6. **Deploy and release:** Bicep, CI, Vercel admin. Write `STOREFRONT.md` and `FORKING.md`, then tag `v1.0.0`.
7. **First store:** fork to `supplements-backend`, deploy it, and build `supplements-storefront` against the contract. This also validates the contract.
8. **Cars and kitchen:** fork, deploy and build their storefronts. Cars decides deposit vs enquiry in its own `Store/` folder.
9. **Later:** transactional emails, then a payment provider, added to the foundation and pulled into the forks.

## 9. Left to the builder
- Exact DTO shapes, pagination (`page`/`pageSize` with a total count), order number format, slug generation, image size limits.
- Admin UI layout.
- Test scope: integration tests for auth/RBAC, the API key, checkout pricing, stock concurrency, inventory movements and discount rules. Everything else is optional.

## 10. Deferred decisions (don't block the foundation)
1. **Payment provider:** left for later (user decision). The order fields are what a provider will set.
2. **Cars checkout:** a reservation with a token deposit (the order already supports partial payment) or an enquiry form. Decided in step 8 inside the cars fork.
3. **Storefront design per store:** each storefront is its own project, planned separately.
