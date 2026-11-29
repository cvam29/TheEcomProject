# M2: catalog-structure

Categories, product types with attributes, and three vertical presets. The API part is `task-M2a` (commit 9edc9fb and its fix round); this part adds the admin screens. Screenshots are in `docs/screens/m2/`.

## Try it yourself
Rebuild the API so it has the M2 migration (`Catalog1`, which enables `citext`): `docker compose up -d --build`. To start with sample data, set `Seed__Preset` to `supplements`, `cars` or `kitchen` on the `api` service first. Then `pnpm --dir admin install`, `pnpm --dir admin dev`, open http://localhost:3001 and log in as `owner@demo.local` / `Passw0rd!`. Compare with `docs/mockups/admin-redesign.html` (`#categories`, `#categories/edit`, `#product-types`, `#product-types/edit`).

1. **Categories** (sidebar, under Catalog): a table of Name, Slug, Status and Order. Sub-categories sit under their parent, indented.
2. **New category**: type a name, leave Slug empty, press **Create category**. A toast says "Category created." and the slug is the name in lowercase with dashes.
3. **New category** again, pick a **Parent category**: the new one shows under it. Use the same slug twice: the Slug field shows "This slug is already in use." and keeps what you typed.
4. **Move up / Move down**: the chevron buttons in the Order column reorder siblings. Reload: the order stays. Turn JavaScript off: it still works, because each button is a form that posts the new order.
5. Open a category that has sub-categories and press **Delete category**: a red notice says it has sub-categories. Delete a leaf category: it is removed and a toast confirms.
6. **Product types**: a table of Type, Attributes (count) and Products (0 until M3). **New product type**, type a name, **Create product type**. You land on the type with an empty Attributes card. A name that differs only in case from another ("PROTEIN powder") shows "already in use" under Name.
7. **Add attribute**: it opens its own form. Leave **Kind** on Text: there is no Options box. Choose **Select**: the Options box appears (one option per line). Choose Number again: it goes away. Fill Label "Flavour", Key "flavour", some options, tick "Shoppers can filter by this", **Create attribute**.
8. Open the attribute: Key is read-only ("Can't change after creating"), Options shows your lines. **Delete attribute** removes it.
9. The attribute chevrons reorder them (also without JavaScript).
10. Log in as `staff@demo.local` (can view categories only): Categories lists everything but has no New category button, no Order buttons, and the names are not links. `/categories/new` goes to the "No access" page. Product types is not in the sidebar, and `/product-types` goes to "No access".
11. Narrow the window to 390px: the Slug column of Categories and the Key and filter columns of the attribute table are hidden so the Order buttons stay on screen.

## Endpoints added
None in this part. The admin uses the M2a API (`GET/POST/PUT/DELETE /admin/categories`, `POST /admin/categories/reorder`, `/admin/product-types`, `/admin/product-types/{id}/attributes`, and `.../attributes/reorder`).

## Admin routes added
- `/categories`, `/categories/new`, `/categories/[id]` (replace the placeholder).
- `/product-types`, `/product-types/new`, `/product-types/[id]` (name, attributes list, delete), `/product-types/[id]/attributes/new`, `/product-types/[id]/attributes/[attrId]`.
- Kit additions: `SelectField` and `TextareaField` (in `ui/field.tsx`), `MoveButtons` (`components/move-buttons.tsx`), `FormPage wide`. `FormState` has an optional `field`, and `formError()` in `lib/api.ts` fills it from a 409 `duplicate`. DESIGN.md describes them.
- `src/lib/schema.d.ts` is regenerated (`pnpm --dir admin gen:api` against a running API).

## Entities and migrations added
None in this part.

## Test counts
- API: 102 (`dotnet test backend`), unchanged by this part.
- UI: 50 (`pnpm --dir admin test:e2e`): 49 pass, 1 skipped (`delete_type_in_use_shows_reason`, `test.fixme` until M3 gives types products).
  - `categories.spec.ts`: `create_category_and_child`, `duplicate_slug_shows_the_field`, `category_with_children_cannot_be_deleted`, `reorder_categories_persists` (JavaScript off), `staff_sees_categories_read_only`.
  - `product-types.spec.ts`: `create_product_type_with_select_attribute`, `duplicate_type_name_shows_the_field`, `attributes_reorder_without_javascript`, `only_settings_managers_open_product_types`, and the fixme.

## Deviations from the plan (and why)
- **Reorder is Move up / Move down buttons**, not drag and drop. They work without JavaScript. Drag and drop can be added on top later.
- **No sort-order number field** on the category form (the mock-up has one): order is changed with the buttons, which keep the API's sibling ordering consistent.
- **No image drop zone** on the category form: uploads arrive with the media module. An existing `imageUrl` is kept on save through a hidden field.
- **The Options box is shown by CSS** (`:has(option:checked)`), so it follows the Kind choice with and without JavaScript.
- **Product type list shows attribute and product counts**, not the attribute names the mock-up shows, because the list endpoint returns counts.
- **Product type pages need `settings.manage`**, like the nav item. The API also lets `products.view` read types (for the product form in M3); there is no screen for that.
- **The type detail and create responses are typed by hand** (`product-types/data.ts`, `actions.ts`): the OpenAPI document has no response schema for them (the endpoints return anonymous objects). Adding `.Produces<...>()` in the API would let `pnpm gen:api` type them.
- **Carried fixes from the M1.4 review:** the toast entrance starts in `useLayoutEffect` (no one-frame flash); the login panel's payment line no longer uses `opacity-80`; the dead `transition-duration` assertion in `reduced_motion_disables_animation` is removed (the remaining opacity-animation count check can fail).

## Known gaps
- Category delete has no products check yet; M3 adds it (the API already returns 409 `in_use` for children). The same goes for deleting a product type.
- With several matching hidden "Activity" copies of a page mounted, `getByLabel` can match the hidden one: tests use `getByRole`, which skips hidden elements.

## Notes for the next module
- **The preset seeds on first boot only** (final review I-1). `Seed:Preset` is applied only while the store has no product types; after that, startup never re-creates a type, attribute, category or demo product the owner deleted (on ACA, every cold start runs the seeder). Within that first run the seeding is still idempotent per key (type name, attribute key, category slug, product slug and SKU), so a run that stopped halfway can be finished by calling `PresetSeeder.RunAsync` by hand. To re-apply a preset, start on an empty database. A fork that seeds its own catalog must keep this rule: deleted data stays deleted.
- The product form (M3) can read `GET /admin/categories` and `GET /admin/product-types[/{id}]` with `products.view`.
- Use `MoveButtons` for any ordered list (variants, images), `formError()` for form actions, and `SelectField` for selects.
- `Seed__Preset` is not set in any compose file; set it in `docker-compose.e2e.yml` if a test needs seeded data.
