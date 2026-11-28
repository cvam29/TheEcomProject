# M1: auth-rbac (+ M1.1: login redesign, review follow-ups)

## Try it yourself
From a fresh clone (Docker running, .NET 10 SDK and pnpm installed):

```bash
docker compose up -d --build                     # postgres, azurite, API on :8080 (migrates + seeds demo users)
cp admin/.env.local.example admin/.env.local     # API_URL=http://localhost:8080, API_KEY=dev-key
pnpm --dir admin install
pnpm --dir admin dev                             # admin on http://localhost:3001
```

Open http://localhost:3001. Demo logins (password `Passw0rd!` for all):

| Email | Role | Sees |
|---|---|---|
| owner@demo.local | Owner | everything, incl. Staff and Roles |
| manager@demo.local | Manager | everything except Staff and Roles |
| staff@demo.local | Staff | Products, Inventory, Categories, Orders, Customers, Dashboard |
| customer@demo.local | none (not staff) | can't log in to the admin ("This account doesn't have admin access. Ask the store owner to add you as staff.") |

Click-through:
1. Open http://localhost:3001/login: the navy panel names the store ("Demo Store", "Prices in INR. Accepts cash on delivery and bank transfer.") and the heading reads **Log in to Demo Store**. Try a wrong password: "Email or password is incorrect." (your email stays filled in). **Show**/**Hide** toggles the password.
   Log in as `owner@demo.local`. You land on the Dashboard; the sidebar shows every section.
2. **Roles → New role**: name it `Editor`, tick only **Products: manage**, Save.
3. **Staff → New staff member**: any email (e.g. `ed@demo.local`), a name, password `Passw0rd!`, tick the `Editor` role, Save.
4. **Log out**, then log in as `ed@demo.local`. You land on **Products** (the Dashboard needs `orders.view`); the sidebar shows only **Products** and **Inventory** (no Staff, no Roles). Visiting `/` sends you back to Products. A role with no permissions at all lands on "Your account has no sections yet. Ask the store owner to give your role permissions."
5. Visit http://localhost:3001/roles directly: you get the **No access** (403) page. Its **Back to Products** link goes to your first section.

Also worth trying: disable JavaScript in the browser and log in: the form still POSTs (credentials never appear in the URL) and you land logged in. As the Owner, open a staff member and tick **Blocked**; they can no longer log in, and their existing refresh token stops working. Open the **Owner** role: it is read-only.

## Endpoints added
- `/auth/*` from `MapIdentityApi<AppUser>()`: `register`, `login` (→ `{ tokenType, accessToken, expiresIn, refreshToken }`), `refresh`, `forgotPassword`, `resetPassword`, `confirmEmail`, `manage/*`. Blocked users get 401 on login (`AppSignInManager.CanSignInAsync`) and on refresh (blocking rotates the security stamp).
- `GET /admin/me` → `{ id, email, fullName, roles[], permissions[] }` (roles/permissions are read from the token).
- `GET /admin/staff?page&pageSize` → `Paged<StaffDto>` (newest first) (`{ id, email, fullName, roles[], isBlocked, createdAt }`), `GET /admin/staff/{id}`, `POST /admin/staff {email, fullName, password, roles[]}` (201), `PUT /admin/staff/{id} {fullName, roles[], isBlocked}`. All need `staff.manage`. Only a user holding the Owner role may grant or remove the Owner role (on create or update) or block or unblock an Owner; anyone else gets **403** (ProblemDetails).
- `GET /admin/roles` → `[{ id, name, permissions[] }]`, `POST /admin/roles {name, permissions[]}` (201), `PUT /admin/roles/{id}`, `DELETE /admin/roles/{id}` (204). All need `staff.manage`. Changing a role's permission set rotates its members' security stamps (they must log in again); a rename or no-op save does not.
- 409 `code`s: `role_exists`, `role_in_use`, `owner_role_locked`, `email_taken`, `self_lockout` (you can't block yourself or drop your own Owner role). Unknown permission/role names → 400.
- Every `/admin/*` route: no/invalid token 401; authenticated but not staff, or missing the permission, 403.

## Admin routes added
- `/login` (server action → `/auth/login`, then `/admin/me` to reject non-staff; redirects to the user's first accessible nav item), `/403`. Store name/currency/payment methods come from `GET /store/settings`; if that fails the page shows "Ecom Admin" and "Log in" and still works.
- `/403`'s back link goes to the user's first section ("Back to Products"), or to `/` if they have none.
- `/` (Dashboard) needs `orders.view`; without it the page redirects to the user's first section, or shows the no-sections message.
- `(admin)` group, guarded by `src/proxy.ts` (no `admin_session` cookie → `/login`): `/` dashboard (store name), `/staff`, `/staff/new`, `/staff/[id]`, `/roles`, `/roles/new`, `/roles/[id]`.
- `/(admin)/[section]` placeholder for the nav entries later modules fill (products, inventory, categories, attributes, discounts, orders, customers). A real `(admin)/products/page.tsx` overrides it; the nav list is `src/app/(admin)/nav.ts`.
- Helpers: `lib/session.ts` (`getSession/setSession/clearSession`, httpOnly `admin_session` cookie, sameSite lax, secure in production), `lib/api.ts` (`api()` adds the bearer; on 401 refreshes once and retries; `problemMessage(error)`), `lib/auth.ts` (`getMe()`, `can(me, p | p[])`, `requirePermission(p | p[])` → `/403`).

## Entities and migrations added
- `AppUser : IdentityUser<Guid>` (+ `FullName`, `Phone`, `IsStaff`, `IsBlocked`, `CreatedAt`; Id = `Guid.CreateVersion7()`), Identity tables, `DataProtectionKeys`.
- Migration `Init` (`backend/Ecom.Api/Data/Migrations`). Startup runs `MigrateAsync()` in every environment except Production, then `Seeder.RunAsync`.
- Seeder (idempotent): roles Owner/Manager/Staff per `Permissions.DefaultRoles`; the Owner role is topped up to `Permissions.All` on every run, other existing roles are left alone. Owner user from `Seed:AdminEmail` + `Seed:AdminPassword` if set; demo users if `Seed:DemoUsers=true`.

## Test counts
- API: 26 (`dotnet test backend`)
- UI: 16 (`pnpm --dir admin test:e2e`; needs `docker compose up -d --build` first)

## Deviations from the plan (and why)
- **`RevokedPermission_LostAfterRefresh`:** changing a role's permissions rotates its members' security stamps (controller ruling). `/auth/refresh` validates the stamp, so the old refresh token gets **401** rather than a token with fewer permissions; the test asserts that, then logs in again and sees `permissions == []`. The admin handles it the same way: a failed refresh sends the user to `/login`.
- **No `SecurityStampValidator` options:** that validator only runs for cookie auth. Bearer refresh is covered by the stamp check in `/auth/refresh` plus `CanSignInAsync`.
- `ApiFactory` now runs in environment `Test` (was Production) so startup migrates and seeds; it also gained `LoginAsync` and `WithToken` next to `ClientAs`.
- Added `GET /admin/staff/{id}` (the edit screen needs it) and the `self_lockout` guard.
- `/` is now behind login, so `skeleton.spec.ts` logs in first.
- `pnpm dev` now runs on port 3001 (spec §7.6); Playwright calls `pnpm dev`.
- Housekeeping: constant-time API key compare; `cn` from `clsx` + `tailwind-merge` (npm `cn` removed); title "Ecom Admin"; `dotnet-ef` 10.0.15 pinned in `dotnet-tools.json` (run `dotnet tool restore`).
- Extra tests beyond the brief: refresh happy path, staff paging, unused role delete, unknown permission 400, self-lockout 409; UI: customer can't log in, block via UI, Owner role read-only.

## Known gaps
- Access tokens stay valid until they expire (Identity default 1 hour) after a block or role change; only refresh and login are cut off. Shorten `BearerTokenOptions.BearerTokenExpiration` if that matters.
- During a server render the admin can't write cookies, so after the access token expires each render refreshes again until a Server Action runs (marked `ponytail:` in `lib/api.ts`). Moving the refresh into `proxy.ts` fixes it if the API load shows up.
- `staff.manage` is effectively full admin: its holder can create a role with every permission and assign it. Only grant it to trusted people.
- The session cookie holds both tokens (~3 KB of a 4 KB budget). Adding many more claims would need a split cookie.
- `x.manage` does not imply `x.view` in the API policies; the nav shows a section for either. Decide in M2 whether `*.view` endpoints should also accept `*.manage`.
- Logout deletes the session cookie, but the stateless refresh token inside it stays valid until it expires (inherent to `MapIdentityApi`; there is no server-side revoke).
- Identity lockout (5 failures, 5 minutes) also applies to the demo users: repeated wrong-password runs can lock `owner@demo.local` for a few minutes.
- No rate limiter on `/auth/login` yet (spec §7.2 rate limiter is still pending from M0). Identity lockout (5 failures) is on.

## M1.1 changes (login redesign + review follow-ups)
- Login page redesigned (Archivo incl. `wdth` axis, now the font for the whole admin; tokens `panel/canvas/ink/ink-muted/tape/danger` in `globals.css`, `focus-tape` utility). `--muted` from the brief is `ink-muted` here because shadcn already owns `--muted`.
- `ActionForm` now passes the action to `<form action>` too, so before hydration forms POST as server actions instead of a native GET (which leaked the password into the URL). React adds `method`/`enctype` itself; an explicit `method` triggers a React warning.
- `DataProtection` uses `SetApplicationName("Ecom.Api")`, so `dotnet run` and the container accept each other's tokens (both share the DB key ring). Tokens issued before this change are invalid once.
- Staff list is ordered newest first (was by email), so a just-added member is on page 1 even when the dev DB has piled up e2e users.
- `proxy.ts` matcher: the TS string now says `"\\."`, so the regex really escapes the dot in the `svg|png|ico` exclusion (`"\."` was just `.`).
- `/login` is rendered per request (`export const instant = false`, so Cache Components doesn't require a static shell). That way the store name is in the first HTML and works without JavaScript. "Ecom Admin"/"Log in" shows only when `/store/settings` fails.
- On a login error, both inputs get `aria-invalid="true"` and `aria-describedby="login-error"`.
- Screens: `docs/screens/m1.1/`.

## Notes for the next module
- Protect endpoints with `var admin = app.MapAdmin();` then `admin.MapGet(...).RequireAuthorization(Permissions.ProductsView)`.
- Conflicts: `Problems.Conflict("code", "title")`; single-field 400: `Problems.Invalid("field", "msg")`; paging: `Paging.Clamp(page, pageSize)` + `Paged<T>`.
- e2e: `loginAs(page, email, landing = "/")`; `createStaffWith(permissions)` (in `e2e/helpers.ts`) sets up a role + user through the API.
- Tests: `await f.ClientAs("manager@demo.local")` gives key + bearer. Tests share one DB per run, so use unique names.
- Admin pages: async content inside its own `<Suspense>` (see any `(admin)` page), `await requirePermission(...)` first. Forms use `useActionState` + `ActionForm` (keeps input on error) and `Field`/`Check`/`FormError` from `components/form.tsx`.
- Next keeps visited routes mounted but hidden, so Playwright locators should be scoped to `page.getByRole("main")` (see `e2e/helpers.ts`).
