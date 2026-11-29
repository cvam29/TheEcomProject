# Headless Ecom Foundation: Design

**Date:** 2026-11-28
**Status:** Draft, awaiting approval. Builder check done on the original; the 2026-11-28 revision below has not had one.

**Revised 2026-11-28 (admin redesign round, user decisions from the mock-up review):**
- **Admin look:** redesigned to "quiet chrome" (§7.3). The reference mock-up is `docs/mockups/admin-redesign.html`.
- **Added:** product types that hold attributes, collections, rich-text product descriptions, saved customer addresses, a payment record per attempt, returns, and transactional emails with editable templates.
- **UPI and invoices in the admin:** an order's Payments tab shows the UPI QR code and link, and a new Invoice tab shows the tax invoice (§7.3, §7.7). The rules in §7.7 are unchanged.
- **Removed:** the separate Inventory section and the `InventoryMovement` history. Stock is a number on the variant.
- **Open after this revision:** §10 items 4–6.

**Revised again 2026-11-28 (review fixes, user approved "apply the spec fixes"):**
- **Refunds are tracked separately from payments.** `AmountRefunded` sits beside `AmountPaid`, so a refund never creates a "balance due". `PartiallyRefunded` is added.
- **Cancelling a paid order** requires refunding first.
- **GST fields** are added to the data model table.
- **Invoice totals have no rounding row.** Rounding leftovers go to the last line.
- **Password-reset links** come from config.
- **Address edits** leave an automatic order note.
- **Resolved §10 items 4–6:**
  - credit notes are in scope with returns;
  - email is sent over SMTP (MailKit), with Mailpit locally;
  - the details taken from the mock-up are accepted as written.

**Revised a third time 2026-11-28 (whole-progress review; controller rulings, user may override):**
- **Orders:**
  - a row version (`xmin`) on `Order`;
  - an append-only `OrderEvent` log replaces the free-text `Notes`;
  - `LineTotal` is the pre-discount value, with `LineDiscount` beside it;
  - shipping tax is stored;
  - `ReturnedTotal` reduces what's owed, and cancelled orders owe nothing.
- **Stock and discount usage** are taken with conditional updates.
- **GST:** CGST and SGST are always equal halves; invoice dates and the financial year are in IST; numbering uses an atomic upsert; receipts use the invoice prefix; credit-note amounts are stored.
- **Emails:** customers confirm their email through the storefront, and email links go to the storefront or admin, never the key-protected API.
- **Permissions:** `*.manage` includes `*.view`.
- **Errors:** duplicates return 409 `duplicate`.
- **Presets** move into the API project.
- **The PDF** embeds its own font.

**Revised a fourth time 2026-11-29 (user decision: "add the storefront in same repo"):**
- **The storefront moves into the template** as `/storefront`, beside `/admin`. Each fork gets it and restyles it. Its design is `docs/superpowers/specs/2026-11-29-storefront-design.md`.
- This reverses the non-goal "storefront code in the foundation" (§3) and the "separate repo per store" parts of §1, §7.1, §7.4, §7.6 and §8. Where a section below still says otherwise, this note wins.
- `docs/STOREFRONT.md` stays the API contract the storefront is built against.

## 1. Intent

Build **our own headless commerce engine**: a .NET API plus its admin panel. **No commercetools, Shopify or other commerce SaaS.**

It lives in one template repo. Each new store **forks the template and owns its copy outright**, with its own database and its own deployment, and changes the code however it needs.

**The storefront is part of the foundation** (revised 2026-11-29; it was a separate project per store before). It is `/storefront`, a Next.js project that talks to the store's API through a documented contract, and each fork restyles its copy.

The first three stores are **Supplements**, **Pre-owned Cars** and **Kitchen Crockery**.

## 2. Goals
- **Fast setup:** a new store backend runs (API, database, admin, deployed) by forking the template, picking a vertical preset, setting env vars and running one Bicep deployment.
- **Admin out of the box:** permission-based RBAC, products with stock, product types, categories, collections, discounts, customers, orders (payments and returns) and email templates.
- **Clear storefront contract:** a separately built Next.js storefront can integrate from the OpenAPI doc plus a short guide.
- **Easy to change per store.** Plain, obvious code beats extension points.
- **Clean upstream pulls:** pulling foundation fixes into a store (`git pull upstream`) stays low in conflicts.

## 3. Non-goals (v1)
- ~~Storefront code in the foundation.~~ Reversed 2026-11-29: the template ships `/storefront`.
- **Multi-tenancy, cross-store admin, or shared infrastructure** between stores.
- **Shared packages** (no NuGet or npm publishing) and **plugin or extension systems.**
- **Third-party commerce platforms**, payment providers (payment is recorded on the order, provider later), carrier shipping, multi-currency, multi-warehouse, reviews, wishlists, stock reservation for items sitting in carts. (Server-side carts were a non-goal until 2026-11-29; the user asked for them, see §7.8.)
- **External tax engines.** GST is calculated in-house (§7.7), including credit notes for returns. E-invoicing (IRN) and the used-car margin scheme are deferred.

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
    Features/        Catalog/ Discounts/ Orders/ Customers/ Staff/ Uploads/ Dashboard/ Emails/
    Presets/         supplements.json, cars.json, kitchen.json (embedded resources, so they ship inside the image)
    Store/           ← store-specific backend code lives here (empty in template)
  Ecom.Api.Tests/    WebApplicationFactory + Testcontainers Postgres
  Dockerfile
/admin               Next.js 16 admin panel (shadcn/ui), types generated from the API's OpenAPI doc
/storefront          Next.js 16 storefront (added 2026-11-29, see its own spec)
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
- New store tables go in a partial-class file, `Data/AppDbContext.Store.cs` (`AppDbContext` is `partial` and calls `partial void OnModelCreatingStore(ModelBuilder b)` last), with their own migrations. When merging upstream, keep both sides of any `AppDbContextModelSnapshot` conflict. A follow-up `dotnet ef migrations add` must produce an empty migration.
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
- **`x.manage` includes `x.view`** (2026-11-28): each `*.view` policy accepts either permission.
- **Cross-area reads:** a few reads also accept a related permission (e.g. product types and categories are readable with `products.view`, because the product form needs them), via a shared `AnyOf(...)` policy.
- **Staff accounts** created in the admin are email-confirmed automatically.

| Permission | Owner | Manager | Staff |
|---|:-:|:-:|:-:|
| products.view / .manage (incl. stock, collections, uploads) | ✓/✓ | ✓/✓ | ✓/– |
| categories.view / .manage | ✓/✓ | ✓/✓ | ✓/– |
| discounts.view / .manage | ✓/✓ | ✓/✓ | –/– |
| customers.view / .manage | ✓/✓ | ✓/✓ | ✓/– |
| orders.view / .manage (incl. recording payments and returns) | ✓/✓ | ✓/✓ | ✓/✓ |
| staff.manage | ✓ | – | – |
| settings.manage (product types, attributes, email templates) | ✓ | ✓ | – |

**Data model:**

| Entity | Key fields |
|---|---|
| Category | Id, ParentId?, Name, Slug (unique), Description, ImageUrl, SortOrder, IsActive |
| ProductType | Id, Name (unique) |
| AttributeDefinition | Id, ProductTypeId, Key (unique within the type), Label, Kind (Text/Number/Select/Bool), Options[], IsFilterable, IsPublic, SortOrder |
| Product | Id, ProductTypeId, CategoryId, Name, Slug (unique), Description (sanitised HTML), Status (Draft/Active/Archived), Attributes `jsonb` (GIN index), Images `jsonb` (URL list), HsnCode?, GstRate (§7.7), CreatedAt, UpdatedAt |
| ProductVariant | Id, ProductId, Sku (unique), Name, Options `jsonb`, Price, CompareAtPrice?, Stock, TrackInventory (default true), LowStockThreshold, `xmin` concurrency |
| Collection | Id, Name, Slug (unique), Description, ImageUrl, IsActive |
| CollectionProduct | CollectionId, ProductId, SortOrder |
| Discount | Id, Code (unique, case-insensitive), Type (Percent/Fixed), Value, MinSubtotal?, StartsAt?, EndsAt?, MaxUses?, UsedCount, IsActive |
| AppUser | Identity fields + FullName, Phone, IsStaff, IsBlocked, CreatedAt |
| CustomerAddress | Id, UserId, Label, FullName, Phone, Line1, Line2?, City, StateCode (GST state code, §7.7), Pincode, IsDefault |
| Order | Id, Number, UserId?, Email, AccessToken (random), Status, PaymentStatus, PaymentMethod (chosen at checkout), AmountPaid, AmountRefunded, ReturnedTotal, Subtotal, DiscountCode?, DiscountTotal, ShippingTotal, Total, ShippingAddress `jsonb` `{fullName, phone, line1, line2?, city, stateCode, pincode}`, BuyerGstin?, PlaceOfSupply (GST state code), TaxableTotal, CgstTotal, SgstTotal, IgstTotal (all including shipping), ShippingTaxable, ShippingCgst, ShippingSgst, ShippingIgst, CreatedAt, Version (`xmin`) |
| OrderLine | OrderId, VariantId, snapshot of ProductName/VariantName/Sku/UnitPrice, Quantity, LineTotal (= UnitPrice × Quantity, before discount), LineDiscount (its share of the order discount), HsnCode?, GstRate, TaxableValue, Cgst, Sgst, Igst (TaxableValue + Cgst + Sgst + Igst = LineTotal − LineDiscount) |
| OrderEvent | Id, OrderId, At, ByUserId?, Kind (Status/Note/Address/Payment/Refund/Return/Invoice), Text. Append-only: the order's timeline and audit trail, including staff notes |
| OrderPayment | Id, OrderId, Kind (Payment/Refund), Method, Amount (always positive), Result (Successful/Failed), Reference?, Note?, ReturnId?, RecordedByUserId?, CreatedAt |
| OrderReturn | Id, OrderId, Reason, Note?, Restock (bool), RefundAmount, RefundMethod?, RecordedByUserId, CreatedAt |
| OrderReturnLine | ReturnId, OrderLineId, Quantity, Value (returned goods' value after discount), Taxable, Cgst, Sgst, Igst (the credited amounts, stored when the return is recorded) |
| Invoice | Id, OrderId, ReturnId? (credit notes only), Kind (TaxInvoice/Receipt/CreditNote), Number (unique), InvoiceDate (IST), FinancialYear, plus the tax amounts it covers. Unique partial index on `OrderId WHERE Kind <> CreditNote` |
| InvoiceSequence | Series (e.g. `INV26-27`, `CN26-27`) (PK), Next |
| EmailTemplate | Key (fixed set, see "Emails"), Subject, Heading, Body, ButtonLabel?, IsEnabled |

**Rules:**
- **Variants:** every product has at least one variant. Carts and orders always reference a variant.
- **Money:** `numeric(12,2)`, one currency per store, prices include GST. Tax is calculated back from the price (§7.7).
- **Pricing:** the server always reprices. Storefronts never send prices.
- **Shipping:** a flat rate plus a free-shipping threshold, both from config.

**Product types and attributes** (user decision 2026-11-28):
- **A type holds its attributes.** Every product has exactly one `ProductType`, and each `AttributeDefinition` belongs to one type. Two types that both need "Flavour" each define their own.
- **Product form:** the attribute fields shown for a product are its type's definitions. Values still live in `Product.Attributes` (jsonb), keyed by the definition's `Key`.
- **Changing a product's type** drops the values whose keys the new type doesn't define. The admin warns before saving.
- **Deleting a type** is refused while products use it.
- **Naming:** an attribute's Text/Number/Select/Bool setting is called `Kind`, so "type" always means product type.

**Collections** (user decision 2026-11-28):
- A collection is a hand-picked, ordered list of products (best sellers, a festival sale). A product can be in any number of collections, and its category is unaffected.
- Inactive collections are hidden from the storefront. Deleting a collection leaves its products alone.

**Product description** is rich text, stored as HTML.
- The API sanitises it on every save against an allow-list: `p`, `br`, `strong`/`b`, `em`/`i`, `h3`, `ul`, `ol`, `li`, `a[href]` (http, https and mailto only).
- Storefronts can render the stored HTML as is.

**Stock** (user decision 2026-11-28: no separate inventory records):
- **Where stock lives:** `Stock` is a number on each variant, edited in the product's variants table. There is no Inventory section, no adjustment endpoint and no movement history.
- **Placing an order** decrements stock with a conditional update: `UPDATE … SET stock = stock − q WHERE id = … AND (NOT track OR stock >= q)`. Zero rows updated means `out_of_stock`. Busy variants with plenty of stock never fail spuriously, and the last unit is never oversold.
- **Cancelling an order** adds its quantities back. A return adds them back only when staff tick "put returned items back in stock".
- **Staff edits** set the number directly. The same `xmin` check rejects a save that would overwrite a sale made in the meantime.
- **Unlimited stock:** `TrackInventory=false`, for made-to-order items.
- **Low stock:** `LowStockThreshold` feeds the dashboard's low-stock list.
- **Public availability:** the API exposes `InStock`, `Low` or `OutOfStock`, never raw counts.

**Orders and payment:**
- **Fulfilment status:** `Status` is `Pending → Confirmed → Shipped → Delivered`, plus `Cancelled`. Cancelling restocks the items.
- **Transitions:** allowed transitions are a small table in code, and every change requires `orders.manage`.
- **Payments are recorded by staff, with no provider (user decision).**
  - Checkout offers the methods in `Store__PaymentMethods` (e.g. `COD,BankTransfer,UPI`).
  - **Every payment attempt is a row** (user decision 2026-11-28): staff record an `OrderPayment` (`Kind=Payment`) with its method, amount, result (Successful or Failed) and an optional reference and note. Failed attempts are kept and shown, but don't count as paid.
  - **Refunds are rows too:** an `OrderPayment` with `Kind=Refund` and `Result=Successful`, linked to its return when there is one.
  - A future provider webhook would insert the same rows.
- **Money on the order** (review fix 2026-11-28: refunds never create a balance due). All of these are recomputed from the rows in the same transaction as any payment, refund or return:
  - `AmountPaid` = the sum of successful `Payment` rows.
  - `AmountRefunded` = the sum of `Refund` rows.
  - `ReturnedTotal` = the sum of returned goods' value over all returns. A return reduces what is owed, so a delivered COD order returned before payment owes only the rest (controller ruling).
  - `NetTotal` = `Total − ReturnedTotal`.
  - `BalanceDue` = `0` when `Status = Cancelled`, otherwise `max(0, NetTotal − AmountPaid)`. Refunds never add to it.
  - `PaymentStatus`, in order of precedence:
    1. once any refund exists: `PartiallyRefunded` while `AmountRefunded < AmountPaid`, and `Refunded` when `AmountRefunded = AmountPaid`;
    2. otherwise `Unpaid` when `AmountPaid = 0`;
    3. `PartiallyPaid` when `0 < AmountPaid < NetTotal`;
    4. `Paid` when `AmountPaid ≥ NetTotal`.
  - A successful payment can't exceed `BalanceDue` (409 `over_balance`). Payments on a Cancelled order are refused (409 `invalid_transition`).
  - A refund can't exceed `AmountPaid − AmountRefunded`.
  - **Concurrency:** `Order` has a row version (`xmin`). Every payment, refund, return, status change and address change loads and saves the order under it, so two simultaneous actions can't both pass the same check. The loser gets 409 `concurrency`.
- **Cancelling an order that holds money** (review fix): an order can't be cancelled while `AmountPaid − AmountRefunded > 0`. The admin's Cancel action asks for the refund (amount pre-filled with what's held, plus method and reference) and records the `Refund` row and the cancellation in one transaction. A car deposit is handled this way.
- **Returns** (user decision 2026-11-28):
  - Staff record a return on a Shipped or Delivered order: which lines and how many of each, a reason, whether to restock, and a refund amount and method.
  - Quantities can't exceed what was ordered minus what was already returned. The refund can't exceed `AmountPaid − AmountRefunded`.
  - The refund is recorded as a `Refund` row in the same transaction.
  - An order can have several returns. A return doesn't change `Status`.
  - **Credit note** (resolved §10 item 4): when the order has a tax invoice, each return with returned lines issues a GST credit note in the same transaction (§7.7).
- **Unpaid orders** in `Pending` hold stock until staff cancel them. Add an auto-expiry job only if stuck orders become a real problem.
- **Discounts:** order-level only. They are validated in quote and in place-order. `UsedCount` is incremented in the same transaction with a conditional update (`WHERE MaxUses IS NULL OR UsedCount < MaxUses`; zero rows means `discount_invalid`).
- **Order timeline:** every status change, payment, refund, return, address change, invoice and staff note appends an `OrderEvent` (who and when). Staff notes are added, never edited, so the audit trail can't be erased.
- **Duplicates:** a unique-key clash (slug, SKU, code, name, email) returns 409 with `code: "duplicate"` and a `field` extension. One shared mapper turns Postgres error 23505 into this, so races don't become 500s. The existing M1 codes `role_exists` and `email_taken` stay.

**Guest checkout:**
- An anonymous order stores the email with `UserId = null`. It is **never** attached to an existing account automatically.
- Guests view their order with `GET /store/orders/{number}?token={AccessToken}`.
- A customer with a confirmed email can claim guest orders sent to that email (a storefront feature; the foundation provides the confirmation flow).
- Admin "Customers" lists registered customers. Guest orders are found through order search by email.

**Customer addresses** (user decision 2026-11-28):
- A logged-in shopper saves addresses in the storefront, marks one as default, and picks one at checkout. Guests type an address each time.
- **Orders keep their own copy.** Placing an order snapshots the chosen address into `Order.ShippingAddress`, so editing or deleting a saved address never changes a past order.
- **Admin:** a customer's Addresses tab lists them read-only. An order's Shipping tab shows its delivery address, which staff can edit, or replace with another of the customer's saved addresses, until the order is Shipped.
- **Tax:** changing the delivery state before shipping recalculates the CGST/SGST or IGST split (§7.7). The invoice isn't issued until Shipped, so no invoice is affected.
- **Audit:** every address change appends an automatic order note with the staff email, the old and new state, and whether the tax split changed (review fix).

**Emails** (user decision 2026-11-28; moved up from "later"):
- **Eight fixed emails**, each tied to one event: order confirmation (order placed; carries the UPI link when UPI is the chosen method), payment received (successful payment recorded), order shipped (links to the tax invoice), order delivered, order cancelled, return recorded, welcome (account created) and password reset.
- **Templates:** each has an editable subject, heading, message and optional button label, plus an on/off switch. The layout (store name, heading, message, order summary, button, footer) is one shared HTML layout in code that staff can't edit. Defaults are seeded.
- **Placeholders** such as `{{customer_name}}`, `{{store_name}}`, `{{order_number}}`, `{{amount_paid}}`, `{{balance_due}}` and `{{refund_amount}}` are filled in at send time. An unknown placeholder is left as typed.
- **Sending** happens after the triggering transaction commits. A failed send is logged and never fails or rolls back the action that caused it. There is no queue or retry in v1.
- **Links in emails never point at the API**, which needs a key no browser has.
  - Order links go to `{Store:StorefrontUrl}/orders/{number}?token={AccessToken}`, where the storefront shows the order, the UPI QR code and the invoice links.
  - Staff links go to the admin.
- **Email confirmation** (controller ruling): customers confirm their email.
  - Identity's confirmation email *is* the Welcome email. Its button links to `{Email:CustomerConfirmUrl}?userId=&code=`, and the storefront page calls `/auth/confirmEmail` server-side.
  - Welcome is sent only on register, not on resend-confirmation or email change; those send a plain confirmation using the same template, with "Confirm your email" as the subject.
  - Identity requires a confirmed email for password reset, so customers must confirm first.
  - Staff are auto-confirmed.
- **Password reset and welcome** plug into Identity's email hook, so `/auth/forgotPassword` works without extra endpoints.
  - The reset email's button links to `Email:StaffResetUrl` for staff users and `Email:CustomerResetUrl` for customers (review fix).
  - `?email={email}&code={code}` is appended to the link, URL-encoded.
  - Staff reset in the admin; customers reset in that store's storefront.
- **Test send:** staff can send any template to their own address, filled with sample data.
- **Provider** (resolved §10 item 5): plain SMTP through **MailKit**, so each store brings its own provider (Azure Communication Services SMTP, SES, Zoho, Gmail…).
  - **Local dev:** `docker-compose` adds **Mailpit**, an SMTP catcher with a web inbox on `:8025`, so emails can be read in a browser.
  - **Tests:** use an in-memory sender.
  - **No config:** with no `Email:Smtp:Host` set, emails are written to the log.

**API surface:**
```
Storefront (/store/*, API key, rate-limited)
GET  /store/settings              store name, currency, payment methods, shipping rules
GET  /store/categories
GET  /store/collections           active collections
GET  /store/attributes?productType=   public filter definitions; without productType, all of them merged by key
GET  /store/products?category=&collection=&productType=&q=&minPrice=&maxPrice=&sort=&page=&pageSize=&attr[key]=value
GET  /store/products/{slug}
POST /store/checkout/quote        {lines[{variantId, qty}], discountCode?}
POST /store/orders                {lines[], email, address | addressId, paymentMethod, discountCode?}  (customer auth optional; addressId needs it)
GET  /store/orders/{number}?token=   guest lookup (incl. balanceDue, upiLink, invoice/credit-note links)
GET  /store/orders/{number}/invoice.pdf?token=, /store/orders/{number}/credit-notes/{cn}.pdf?token=
GET  /store/me/orders, /store/me/orders/{number}, …/invoice.pdf, …/credit-notes/{cn}.pdf    (customer)
     /store/me/addresses          CRUD, set default                                      (customer)
/auth/*                           Identity API (register, login, refresh, forgot/reset)

Admin (/admin/*, API key + staff + permission)
products, categories, collections, discounts   CRUD (collections also add/remove/reorder products)
product-types   CRUD, with attribute CRUD nested under a type
customers   list/search, detail with orders and addresses, block/unblock
orders      list/filter (incl. email), detail (incl. balanceDue, upiLink), PATCH status, POST cancel {refund?: {method, reference?}},
            PUT shipping address, notes
            payments: list (payments and refunds), POST {method, amount, result, reference?, note?}, POST refund {amount, method, reference?, note?}
            returns:  list, POST {lines[{orderLineId, qty}], reason, restock, refundAmount, refundMethod?, note?}
            invoice:  GET preview (HTML data), GET invoice.pdf, GET credit-notes/{number}.pdf
            upi-qr:   GET upi-qr.svg (balance due)
email-templates   list, GET/PUT one, POST test send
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
- `Email__From`, `Email__Smtp__Host`, `Email__Smtp__Port`, `Email__Smtp__User`, `Email__Smtp__Password`, `Email__Smtp__UseTls`, `Email__StaffResetUrl`, `Email__CustomerResetUrl`, `Email__CustomerConfirmUrl`
- `Store__StorefrontUrl` (order links in emails), `Blob__PublicBaseUrl` (public base URL for uploaded images, e.g. `http://localhost:10000/devstoreaccount1` in dev), `RateLimit__PermitLimit` (default 120 per minute; tests raise it)
- `Tax__CreditNotePrefix` (default `CN`)
- `Seed__Preset`, `Seed__AdminEmail`, `Seed__AdminPassword`

**Seeding** is idempotent and runs on startup. It creates the roles and the Owner user, then loads `/presets/{Seed__Preset}.json`.

### 7.3 Admin panel (`/admin`, part of the foundation)
- **Stack:** Next.js 16 with shadcn/ui and Tailwind. Types are generated from `/openapi/v1.json` using `openapi-typescript` + `openapi-fetch` (`pnpm gen:api`).
- **Calls stay on the server.** All API calls come from the Next.js server, which holds the API key and keeps the staff token in an httpOnly cookie. There is no CORS and no API URL in the browser.
- **Permissions:** the UI hides actions the user lacks permission for (from `/admin/me`). The API is the enforcer.

**Screens** (as in the mock-up `docs/mockups/admin-redesign.html`; open it in a browser and click through):

| Section | List | Detail |
|---|---|---|
| Dashboard | n/a | revenue 7d/30d, order count, orders waiting to be confirmed, low stock, latest orders |
| Products | type, category, status, price, stock | details with rich-text description, images, the type's attribute fields, variants table (price, stock, low-stock level), status, product type, category, tax (HSN code, GST rate), collections. Create and delete. |
| Categories | nested, sort order, status | details, parent, image, active. Create and delete. |
| Collections | slug, product count, status | details, image, active, ordered product list with add and remove. Create and delete. |
| Product types | attributes, product count | name, attribute table. Each attribute opens its own form (label, key, kind, options, filterable, public). Create and delete. |
| Orders | status tabs, search by email | five tabs: **General** (items linking to their products, totals, notes, status actions, customer link), **Shipping** (delivery address, saved-address picker, shipping charge), **Returns** (past returns, record a return), **Payments** (every attempt with method, total and result; balance due; the UPI QR code and link for the balance when UPI is enabled; record a payment), **Invoice** (the tax invoice as it will print, and the PDF download once issued). No create or delete. |
| Customers | search | two tabs: **Overview** (their orders, details, blocked) and **Addresses** (saved addresses, read-only). No create or delete. |
| Discounts | value, minimum order, dates, uses, status | code, type, value, limits, active. Create and delete. |
| Staff | roles, status | details, roles, blocked. Create; no delete. |
| Roles | permission summary | name, permission matrix. Create and delete. |
| Email templates | sent when, subject, on/off | subject, heading, message, button label, on/off, test send, with a live preview beside the form. No create or delete. |

**Design direction: "quiet chrome"** (user decision 2026-11-28; replaces the M1.2 rules "no shadows, no card grids, navy sidebar"):
- **Sidebar:** a pale neutral rail with a hairline edge. Nav is grouped (Catalog, Sales, Team, Settings) with one icon set (lucide, 16px, 1.5 stroke). The account and a log-out button sit at the bottom, with no pop-up menu.
- **Colour:** surfaces are one neutral ramp derived from the brand ink and canvas. The brand panel colour marks the store mark, the selected nav item, tabs, checkboxes and links. The brand accent appears only on the one primary action per screen and the focus ring.
- **Forks still rebrand with the same six tokens** (`BRANDING.md`), and `check:brand` keeps enforcing contrast.
  - Its pairs change with the new look (review fix). The brand panel colour is now used as text, links and the selected item on white and on the pale rail, so it needs at least 4.5:1 against both.
  - Panel-ink on panel is still checked for the store mark.
- **No CDN scripts** (review fix): the mock-up loads icons and the QR code from CDNs, but the admin uses `lucide-react` and gets QR codes rendered as SVG by the API.
- **Type:** the brand font at weights 400 to 600. Sentence case, no all-caps labels.
- **Surfaces:** white cards with a hairline border, 12px radius and one small neutral shadow. Status is a coloured dot plus text, never colour alone.
- **Forms:** cards per group, a side column for status-like settings, Save and Cancel at the top right of the page so long forms don't hide them.
- **Motion** (Framer Motion, client components only): the nav selection slides between items, menus and the saved notice fade and rise, and a page fades in once on load. Switching tabs doesn't replay it. Everything respects reduced motion.
  - All content is rendered on the server and fully visible without JavaScript (review fix). Motion components only animate things that are already there; nothing starts at `opacity: 0` in the server HTML.
- **Unchanged:** forms submit without JavaScript, and the mobile menu works without it.
- **Where JavaScript only enhances:**
  - the rich-text toolbar (without JS the description is a plain `<textarea name="description">` of HTML);
  - adding variant rows and changing a product's type (without JS, the "Add variant" or type select submits the form with an `intent`, and the server re-renders it);
  - collection reordering (up/down buttons are form posts);
  - the email template live preview (without JS, a "Preview" button posts).
  
  No form *requires* JavaScript.
- **Order notes:** staff notes are added through a note box on the General tab and shown in the order timeline. The mock-up's editable "Staff notes" textarea becomes an append-only composer.
- `admin/DESIGN.md` is rewritten to these rules when the redesign is built.

### 7.4 Storefront contract (`docs/STOREFRONT.md`; no storefront code in the foundation)
Any store's separately built Next.js storefront must do the following:
- **Server-only calls:** call the API only from its server (Server Components, Server Actions, Route Handlers), sending `X-Api-Key` and `X-Client-IP`.
- **Typed client:** generate types from the store API's `/openapi/v1.json`. `openapi-typescript` + `openapi-fetch` is recommended.
- **Customer sessions:** keep customer tokens from `/auth/*` in httpOnly cookies and send them as Bearer tokens.
- **Cart:** use the server-side cart (§7.8). Keep a guest cart's `{id, token}` in an httpOnly cookie, merge it into the customer's cart at login, and check out from the cart. `/store/checkout/quote` stays available for stateless pricing.
- **Filters:** build listing filters from `/store/attributes` (pass `productType` on a single-type listing), which keeps the storefront in step with each vertical's preset.
- **Collections:** list them from `/store/collections` and their products with `/store/products?collection=`.
- **Descriptions:** `Product.Description` is HTML the API has already sanitised. Render it as HTML.
- **Saved addresses:** let logged-in shoppers manage `/store/me/addresses` and send `addressId` at checkout. Guests send a full `address`.
- **Guest orders:** after placing an order, show the guest order link (`/store/orders/{number}?token=…`).
- **Caching:** catalog pages can use time-based revalidation (e.g. 60s).

### 7.5 Vertical presets (seed data for the first three backends)

| | Supplements | Pre-owned cars | Kitchen crockery |
|---|---|---|---|
| Product types (one each to start; a store adds more in the admin) | Supplement | Car | Crockery |
| Attributes (on that type) | brand, goal, diet (veg/non-veg), servings, expiry | make, model, year, km driven, fuel, transmission, owners, registration state, VIN (`IsPublic=false`) | material, piece count, dishwasher-safe, microwave-safe, color |
| Variants | flavor × size | one variant, stock 1 | color / set size |
| Key filters | brand, goal, diet, price | make, model, year, km, fuel, price | material, price |

### 7.6 Local dev and deployment
- **Local:** `docker compose up` starts `postgres:17`, Azurite, Mailpit (SMTP `:1025`, inbox `:8025`) and the API on `:8080`. `pnpm dev` in `/admin` starts the admin on `:3001`.
- **e2e isolation:** Playwright runs against its own compose project, with its own ports and a throwaway Postgres, so test data never lands in the dev database.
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
- **No rounding row** (review fix):
  - The order discount is spread across lines in proportion to their totals, with the remainder on the last line (`LineDiscount`), so discounted line totals add up exactly to `Subtotal − DiscountTotal`.
  - The mock-up's "Rounding ₹0.01" row is dropped.
- **Equal CGST and SGST** (controller ruling). For a line's discounted total `V` at rate `r`:
  - `tax = V − round(V / (1 + r/100))`.
  - Intra-state: `Cgst = Sgst = round(tax / 2)` and `Taxable = V − Cgst − Sgst`. The two halves are always equal, and any paisa goes into the taxable value.
  - Inter-state: `Igst = tax` and `Taxable = V − Igst`.
  - Every line therefore adds up exactly, and so does the order. Shipping is one more such line, stored in the order's shipping tax fields.
  - Rounding is to the paisa, `AwayFromZero`.
- **Dates are Indian Standard Time:** the invoice date and the financial year use a fixed UTC+05:30 offset, so an order shipped at 00:30 IST on 1 April belongs to the new year.
- The full tax breakdown is saved on each order line and the order when the order is placed, so later rate changes never alter past orders.

**Addresses:** shipping addresses carry a GST state code. Checkout accepts an optional buyer GSTIN (B2B), which is printed on the invoice.

**When the invoice is issued:** automatically when the order moves to Shipped, i.e. when the goods leave.
- Numbers are gapless per financial year (Apr–Mar), formatted `{prefix}{yy-yy}-{000000}` (e.g. `INV26-27-000123`, max 16 characters).
  - The next number is taken with an atomic upsert on the series row (`INSERT … ON CONFLICT (series) DO UPDATE SET next = next + 1 RETURNING next − 1`). It is safe for the very first number of a year, holds a row lock until commit, and consumes nothing on rollback.
  - Receipts (stores without a GSTIN) use the same `Tax:InvoicePrefix` series.
- There is exactly one tax invoice or receipt per order, enforced by a unique index. No order can be cancelled after shipping.
- **Rendering inside the container:** the runtime image is chiseled (no ICU, tzdata or system fonts).
  - The PDF embeds its own font, one that includes the ₹ sign, registered with QuestPDF.
  - Indian digit grouping (₹12,34,567.00) and the IST offset are done in code.
  - A smoke check renders a PDF inside the built image.

**Credit notes** (resolved §10 item 4):
- A return on an order that has a tax invoice issues a credit note in the same transaction as the return. It is an `Invoice` row with `Kind=CreditNote`, linked to the return.
- **Numbering:** its own gapless series `{Tax:CreditNotePrefix}{yy-yy}-{000000}` (e.g. `CN26-27-000004`).
- **Contents:**
  - it references the original invoice number and date;
  - its lines are the returned quantities, with taxable value and CGST/SGST or IGST worked out pro rata from the original line snapshot, using the place of supply of the original invoice;
  - when a return brings a line's returned quantity up to everything ordered, that line takes exactly what remains, so credits never exceed the invoice;
  - the amounts are stored on `OrderReturnLine` when the return is recorded, so the PDF always re-renders the same figures;
  - its total equals the returned goods' value, which can differ from the refund amount (e.g. a partial refund for damaged goods). Both appear on the return.
- **Where it's rendered:** the same PDF renderer, titled "Credit note". It is listed on the order's Invoice tab and downloadable wherever the invoice is.
- **No invoice yet:** a return on an order without a tax invoice (a store with no GSTIN) issues no credit note.

**The PDF** (QuestPDF, Community licence) contains:
- supplier legal name, address, GSTIN and state;
- invoice number and date;
- recipient and place of supply;
- per line: HSN, quantity, taxable value, rate, and CGST/SGST or IGST;
- totals, and the total in words in Indian numbering.

It can be downloaded from the admin, from the guest order link and from the customer's account.

**In the admin** (2026-11-28): the order's Invoice tab renders the same invoice data as HTML.
- Before the order ships it is marked "Preview" and has no number or date, so staff can check the HSN codes, the tax split and the buyer details while the address can still be corrected.
- After shipping it shows the issued number and date, and the PDF download.
- A store with no GSTIN gets no Invoice tab.

**Reference looked at:** `piratuks/invoice-builder` (MIT). It is an Electron and TypeScript desktop app, so no code carries over to the .NET API. Two of its ideas are used here: a live preview before the document is final, and a per-document snapshot of the data (already how order lines store their tax breakdown). Its layout builder, quotes and UBL/Peppol export are not needed.

**Deferred:** e-invoicing/IRN (only above the turnover threshold), the GST margin scheme for used cars (decided in the cars fork), and credit notes for price adjustments that aren't returns.

**UPI payment method:**
- The order page shows a `upi://pay` link and QR code for the amount due, with the order number as the payment note.
- Staff confirm receipt in their bank app and record the payment in the admin. There is no automatic verification.
- **In the admin** (2026-11-28): the order's Payments tab shows the same QR code and link for the balance due, with a copy button, so staff can share it or have a customer scan it. Recording the payment adds an `OrderPayment` with method `UPI` and the UPI reference (UTR).
- The amount in the link is always the current balance due, so a part-paid order asks only for the rest.
- The idea comes from YouPI-PG, but no code is reused, because that repo has no licence.
- **Not adopted from YouPI-PG:** its automatic confirmation, which reads the merchant's bank SMS and Gmail alerts through an Android app. The project describes itself as experimental and not for business-critical payments, and it would put bank-alert scraping inside every store. Revisit only with a licensed provider (§10 item 1).

### 7.8 Server-side carts and customer order actions — user decision 2026-11-29
The user asked for a Carts API and order APIs a storefront can use. M8.6 (returns and credit notes) is skipped for now.

**Cart model.**
- `Cart { Id (v7), UserId?, TokenHash? (SHA-256 of the guest token), Status (Active | Converted | Merged), DiscountCode?, StateCode?, OrderNumber?, CreatedAt, UpdatedAt, Version (xmin) }`.
- `CartLine { CartId, VariantId, Qty, AddedAt }`, keyed by (CartId, VariantId). `AddedAt` keeps lines in the order they were added.
- A cart never stores prices. Every response reprices it with the same code as `/store/checkout/quote` (`Checkout`), so it shows the live lines, availability, line errors, discount (and its error), shipping and, when `StateCode` is set, the GST split.
- No stock is reserved while items sit in a cart.

**Guest carts.**
- `POST /store/carts` → 201 `{id, token, …cart}`.
- The token is 32 random bytes, base64url. Only its hash is stored. It is sent as `X-Cart-Token` on every call for that cart and compared in constant time.
- A wrong id or wrong token gives the same 404. A customer's cart is never reachable through the guest routes.

**Customer cart.**
- `/store/me/cart`: one Active cart per customer, created on first use.
- `POST /store/me/cart/merge {cartId, token}` adds the guest cart's quantities to the customer's cart, capped at the per-line maximum, and marks the guest cart Merged. Merging a Converted or Merged guest cart returns 409 `cart_closed`; a wrong id or token is 404.

**Operations** (the same for `/store/carts/{id}` and `/store/me/cart`):
- `GET`;
- `PUT …/lines/{variantId} {qty}` (0 removes the line);
- `DELETE …/lines` (empty the cart);
- `PUT …/discount {code}` / `DELETE …/discount`;
- `PUT …/state {stateCode}` (a GST state code, 400 if unknown) / `DELETE …/state`;
- `POST …/checkout {email, address | addressId, paymentMethod, buyerGstin?}`. Checkout goes through the same place-order path as `POST /store/orders` (same validation, stock and discount concurrency, GST snapshot). In the same transaction it marks the cart Converted with the order number.
- Limits are the same as the quote (≤ 100 lines, qty 1–10,000).
- A Converted or Merged cart rejects every change and a second checkout with 409 `cart_closed`.
- Two concurrent checkouts of one cart create one order.

**Clean-up.** Guest carts untouched for `Carts:GuestTtlDays` (default 30) and closed carts older than that are deleted by a daily background job.

**Customer order actions.**
- `POST /store/me/orders/{number}/cancel` and `POST /store/orders/{number}/cancel?token=` cancel a **Pending** order that holds no money. They restock it and add a `Status` event "Cancelled by the customer".
  - Not Pending → 409 `invalid_transition`.
  - Money held → 409 `money_held` (staff handle refunds).
  - Another customer's order, or a wrong token → 404.
- `GET /store/me/orders?status=` filters by status.

**Docs.** `docs/STOREFRONT.md` walks through browse → cart → merge at login → checkout → order page (UPI QR, invoice PDF, cancel), with request and response examples.

## 8. Build order
1. **Skeleton:** compose, `/health`, OpenAPI, API key check, CI builds the image.
2. **Auth and RBAC:** seeded Owner, permission policies, staff and roles endpoints, tests for 401 and 403.
2b. **Admin redesign:** restyle the shell, the component kit and the screens that already exist (login, dashboard, staff, roles) to §7.3, and rewrite `admin/DESIGN.md`.
3. **Catalog API:** product types with attributes, products with variants and stock, categories, collections, description sanitising, uploads, public catalog with jsonb filters, presets and seeding.
4. **Orders, discounts and customers API:** quote, place order with stock decrement and GST snapshot, status, payment and refund records, saved addresses, guest lookup, discount rules.
5. **Admin panel:** every remaining screen in §7.3, each built with the API slice it needs. Order management adds UPI links and QR codes.
5b. **GST tax invoices** (§7.7): issued on shipping, with an HTML preview and PDF download.
5c. **Returns and credit notes** (§7.2 returns, §7.7 credit notes).
5d. **Emails:** templates, the shared layout, SMTP via MailKit with Mailpit locally, sending on each event, test send.
6. **Deploy and release:** Bicep, CI, Vercel admin. Write `STOREFRONT.md` and `FORKING.md`, then tag `v1.0.0`.
7. **First store:** fork to `supplements-backend`, deploy it, and build `supplements-storefront` against the contract. This also validates the contract.
8. **Cars and kitchen:** fork, deploy and build their storefronts. Cars decides deposit vs enquiry in its own `Store/` folder.
9. **Later:** a payment provider, added to the foundation and pulled into the forks.

## 9. Left to the builder
- Exact DTO shapes, pagination (`page`/`pageSize` with a total count), order number format, slug generation, image size limits.
- Admin details the mock-up doesn't show: mobile layouts, empty and error states, and the exact Framer Motion timings.
- The HTML sanitiser library and the default wording of the eight emails.
- Test scope: integration tests for:
  - auth/RBAC and the API key;
  - checkout pricing and GST maths (no paisa drift);
  - stock concurrency and discount rules;
  - payment and refund totals (failed attempts excluded, refunds never create a balance due);
  - cancel-with-refund;
  - return limits and restocking;
  - invoice and credit-note numbering;
  - description sanitising;
  - address snapshots on orders.
  
  Everything else is optional.

## 10. Deferred decisions (don't block the foundation)
1. **Payment provider:** left for later (user decision). The order fields are what a provider will set.
2. **Cars checkout:** a reservation with a token deposit (the order already supports partial payment) or an enquiry form. Decided in step 8 inside the cars fork.
3. **Storefront design per store:** each storefront is its own project, planned separately.

**Resolved 2026-11-28** (user: "apply the spec fixes"):

4. **Credit notes for returns:** in scope. See §7.7 "Credit notes" and build step 5c.
5. **Email provider:** plain SMTP through MailKit, with Mailpit for local dev (§7.2 "Emails").
6. **Details taken from the mock-up:** accepted as written.
   - Staff may edit an order's delivery address until Shipped (with an automatic note).
   - Returns are allowed on Shipped and Delivered orders.
   - An attribute belongs to exactly one product type.
   - Collections fall under `products.manage`, and email templates under `settings.manage`.
   - Each preset starts with a single product type.

**Controller rulings from the whole-progress review (2026-11-28; the user may override):**

7. **Returns on unpaid orders:** a return's goods value (`ReturnedTotal`) reduces what is owed.
8. **Customer email confirmation:** required, through the storefront confirm page. Staff are auto-confirmed.
9. **CGST/SGST rounding:** always equal halves, with the paisa difference in the taxable value.
