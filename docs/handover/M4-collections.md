# M4: collections

Hand-picked, ordered groups of products. The API part is `task-M4b` (commit 88653ab); this part adds the admin screens and the collection picker in the product editor (built with the M3 editor, tested here). Screenshots are in `docs/screens/m4/`.

## Try it yourself
`docker compose up -d --build` (the API needs the `Collections` migration), `pnpm --dir admin dev`, open http://localhost:3001 and log in as `owner@demo.local` / `Passw0rd!`. Compare with `docs/mockups/admin-redesign.html` (`#collections`, `#collections/edit`).

1. **Collections** (sidebar, under Catalog): empty at first, with one sentence and **New collection**.
2. **New collection**: type "Best sellers", leave Slug empty, keep **Active** ticked, press **Create collection**. You land on the collection ("0 products") with a toast "Collection created.".
3. In the **Products** card, type "whey" in **Search products to add** and press **Search**: matching products not yet in the collection show with an **Add** button. Add two or three. Each add saves at once.
4. The chevrons move a product up or down; **Remove** takes it out. Reload: the order and the removals stuck. "Shown in this order in the storefront" is literal: `/store/products?collection=best-sellers` returns them in this order.
5. Change the description, choose an image under **Image** and press **Save changes**: the image uploads and shows as a preview next time; tick **Remove image** to clear it.
6. Use the slug of another collection: the Slug field says "This slug is already in use".
7. Open a product: the **Collections** card in its side column lists every collection. Tick one and save: the product is at the end of that collection's list. Untick and save: it is gone from it.
8. **Delete collection** removes the collection; its products stay in the store.
9. Turn JavaScript off: search, add, move, remove, save and delete all still work (each is a plain form post).
10. Staff with only **Products: view** see the list and a read-only collection (greyed fields, no Save, no add/move/remove, no Delete).
11. At 390px the Slug column is hidden; on a collection, the side cards move below the product list.

## Endpoints added
None in this part. The admin uses `GET/POST /admin/collections`, `GET/PUT/DELETE /admin/collections/{id}`, `PUT /admin/collections/{id}/products`, `POST /admin/uploads`, and `collectionIds` on the product GET/PUT. The collection GET/POST/PUT responses got `.Produces<CollectionDetail>()` in the M3 commit.

## Admin routes added
- `/collections`, `/collections/new`, `/collections/[id]` (details, visibility, image; ordered product list with search-to-add, move and remove; delete).
- `lib/upload.ts` (`uploadImage`, `chosenFiles`), shared with the product form.
- DESIGN.md: the "lists that save at once inside a form" pattern (`form="…"` buttons).

## Entities and migrations added
None in this part.

## Test counts
- API: 195 (`dotnet test backend`), unchanged.
- UI: 62 (`pnpm --dir admin test:e2e`), all passing. New in `e2e/collections.spec.ts`: `create_collection_add_reorder_remove_products`, `product_editor_collection_picker_updates_membership`, `collection_products_without_javascript`.

## Deviations from the plan (and why)
- **Adding, moving and removing products save at once**, each as its own small form, not on **Save changes**. This matches the reorder buttons elsewhere (categories, attributes) and works without JavaScript. The buttons sit inside the collection's form and point at the small forms with `form="…"`, because forms can't nest.
- **Search to add is a submit, not live search**: type, press Search (or Enter), then Add. Up to 8 matches; products already in the collection are left out.
- **The product list shows status, not price or product type** as the mock-up does: the collection detail endpoint returns id, name, slug, status, image and order only.
- **New collections land on their own page** (like product types), so products can be added straight away. Saving an existing one returns to the list.
- **Image is a file input, not a drop zone**: it uploads when you save, through the same Server Action path as product images.

## Known gaps
- No drag and drop for the order (chevrons only), as with categories.
- A product removed from a collection by the product picker goes back to the end if re-added (the API appends).

## Notes for the next module
- `/store/products?collection=<slug>` and `/store/collections` (M5) reflect these screens: inactive collections are hidden.
