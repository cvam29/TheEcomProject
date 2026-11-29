# Ecom foundation

Headless e-commerce backend (.NET 10 Minimal API + Postgres 17) with a Next.js 16 admin and a Next.js 16 storefront.

```
docker compose up -d --build            # postgres, azurite, mailpit (:8025), api on :8080 (key: dev-key)
cp admin/.env.local.example admin/.env.local
pnpm --dir admin install
pnpm --dir admin dev --port 3001        # admin on :3001
dotnet test backend                     # API tests (Testcontainers, needs Docker)
pnpm --dir admin test:e2e               # UI tests on their own stack (API :18080, admin :3101); E2E_KEEP=1 keeps it up
pnpm --dir admin gen:api                # regenerate admin/src/lib/schema.d.ts
```

Storefront (the shop a customer sees, against the same dev stack):

```
cp storefront/.env.local.example storefront/.env.local
pnpm --dir storefront install
pnpm --dir storefront dev               # storefront on :3000
pnpm --dir storefront test:unit         # variant resolver, money formatting, API failure mapping
pnpm --dir storefront check:brand       # contrast of the brand tokens
pnpm --dir storefront test:e2e          # UI tests on their own stack (project ecom-sf-e2e, API :28080, storefront :3100); E2E_KEEP=1 keeps it up
pnpm --dir storefront gen:api           # regenerate storefront/src/lib/schema.d.ts
```

Every API route except `/health` needs `X-Api-Key`. Module handovers live in `docs/handover/`.

Branding a store fork: [admin/BRANDING.md](admin/BRANDING.md). Building admin screens: [admin/DESIGN.md](admin/DESIGN.md).
