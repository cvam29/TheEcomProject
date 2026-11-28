# M0: skeleton

## Endpoints added
- `GET /health` -> 200 `Healthy`; no key required.
- `GET /store/settings` -> `{ name, currency, flatShipping, freeShippingOver, paymentMethods[] }` from config section `Store`.
- `/openapi/v1.json` and `/scalar` are open without a key in Development only.
- Every other route needs header `X-Api-Key` == `Api:Key` (missing or wrong -> 401 ProblemDetails).

## Admin routes added
- `/` (server component): calls `GET /store/settings` and shows the store name. The API key stays on the Next server (`src/lib/api.ts`).

## Entities and migrations added
None. `AppDbContext` is registered (Npgsql, connection string `ConnectionStrings:Db`) but empty; no migrations yet.

## Test counts
- API: 4 (`dotnet test backend`)
- UI: 1 (`pnpm --dir admin test:e2e`; needs `docker compose up -d --build` first)

## Deviations from the plan (and why)
- `ASPNETCORE_ENVIRONMENT=Development` is set on the compose `api` service, so `pnpm --dir admin gen:api` can fetch the OpenAPI doc (the key bypass is Development only).
- Env lists use CSV (`Store__PaymentMethods=COD,BankTransfer`); `Program.cs` splits it, since the config binder does not split strings into arrays.
- Rate limiter (spec 7.2) is not added yet; the plan's M0 does not list it.
- Package versions are pinned to 10.0.x (`dotnet add package` picked the 11.0 preview for OpenApi).

## Known gaps
- `Blob:ConnectionString` is configured (compose, tests) but nothing uses Azurite yet.
- No `.github/workflows`, `infra/`, `FORKING.md`, or CHANGELOG yet.

## Notes for the next module
- `ApiFactory` (xUnit v2 `IAsyncLifetime`, `Task`) starts Postgres 17 + Azurite, sets `Api:Key=test-key`, `Seed:DemoUsers=true`. Use `[Collection("api")]`; clients via `Anonymous()` / `NoKey()`. It runs in the Production environment.
- Next 16 here has `cacheComponents` on: request-time data must sit under `<Suspense>` after `await connection()`.
- `admin/.env.local` is gitignored; copy `.env.local.example`. After API changes run `pnpm --dir admin gen:api` with the stack up.
- M1: change `AppDbContext` base to the Identity context; extend `api()` with the bearer token; add `loginAs` to `e2e/helpers.ts`.
