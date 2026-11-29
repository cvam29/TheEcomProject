# Admin design system: "quiet chrome"

The look is spec 7.3, drawn in `docs/mockups/admin-redesign.html` (open it and navigate by hash: `#staff`, `#roles/edit`, …). When this file and the mock-up disagree, the spec wins, then this file.

## Rules
- **Sidebar:** a pale neutral rail with a hairline edge. Nav items are grouped (Catalog, Sales, Team, Settings), each with one lucide icon at 16px and 1.5 stroke. The account and a log-out button sit at the bottom, with no pop-up menu. Below 1024px the rail becomes a top bar with a native `<details>` **Menu**.
- **Colour:** surfaces are one neutral ramp derived from the brand ink and canvas. The brand panel colour marks the store mark, the selected nav item, the current tab, ticked checkboxes and links. The brand accent appears only on the **one primary action per screen** and the focus ring.
- **Type:** the brand font at weights 400 to 600. Body 14/20, page title 24/32 semibold, card title 15 semibold, labels 13 medium, help and table heads 12–13 muted. Sentence case everywhere: no all-caps labels, no eyebrow text above headings.
- **Surfaces:** white cards with a hairline border (`border-line`), 12px radius (`rounded-xl`) and one small shadow (`shadow-lift`). The only other shadow is `shadow-pop`, for things that float (the saved toast, the open mobile menu). No gradients.
- **Status:** a coloured dot plus text (`StatusDot`), never colour alone.
- **Forms:** cards per group, a side column for status-like settings, Save and Cancel at the top right of the page (`FormPage`), so a long form never hides them. Forms submit without JavaScript (`ActionForm`).
- **Motion** (Motion for React, `motion/react`, in client components under `src/components/motion/` only): the nav pill slides between items, menus and the saved toast fade and rise, and a page fades in once when its path changes. Switching tabs (a search param) doesn't replay it. Everything respects reduced motion.
- **Visible without JavaScript:** every page is rendered on the server and fully visible with JavaScript off. Motion only animates what is already on screen: nothing starts at `opacity: 0` (or hidden, or off-screen) in the server HTML. Animations start from effects, after hydration.
- **No `<Suspense>` around request-time data** in signed-in pages or the layout. Write a page as `export default async function` that awaits its data. A boundary streams its content as a hidden block that React's inline script reveals, so with JavaScript off it never shows.
- **No Cache Components** (`cacheComponents` is off in `next.config.ts`). With it on, every route is partially prerendered, and a form posted without JavaScript is answered by resuming the static shell, which drops the `useActionState` result: the page comes back as if nothing was posted, so errors, the delete card's reason and the product form's "Add variant" never show. Signed-in pages read cookies, so they render per request anyway.
- **A value that must arrive goes in a hidden input, not on the submit button.** Some engines leave the pressed button out of the posted data (`ActionForm` falls back to the last clicked one). The order status buttons are one small form each for this reason.
- **No CDN scripts.** Icons come from `lucide-react`.
- **Copy:** active verbs ("Create role", "Save changes"), pending labels in -ing form ("Saving…"). Empty states are one sentence that says what to do. No arrows on buttons, no middle-dot strings.

## Token layers
1. **Brand** (`src/brand/brand.css`, `src/brand/index.ts`): six colours, the app name, the font and an optional logo. Forks edit only this layer (see `BRANDING.md`). `pnpm check:brand` checks their contrast.
2. **Semantic** (`src/app/globals.css`, not fork-edited), derived from the brand:
   - `--surface` #fff, `--canvas`, `--ink`, `--ink-muted` #5b6678;
   - the quiet-chrome ramp: `--rail` (ink 4% into canvas), `--line` and `--line-strong` (ink at 10% / 18%), `--hover` (ink 5%), `--tint` (table heads), `--row-hover`, `--mark-tint` (avatars);
   - `--lift` (the one small shadow), `--pop` (floating things);
   - status: `--success`, `--danger`/`--danger-tint`, `--warn`, `--success-bright` (the tick on the dark toast);
   - `--focus` (the accent, drawn with a 1px ink edge).

   shadcn's variables (`--primary`, `--ring`, `--background`, `--sidebar*`, …) map onto these. `check-brand.mjs` reads the `--rail` and `--mark-tint` percentages, so keep them as `color-mix(in srgb, var(--x) N%, …)`.
3. **Tailwind utilities:** `bg-rail`, `bg-surface`, `bg-canvas`, `border-line`, `border-line-strong`, `bg-hover`, `bg-tint`, `bg-row-hover`, `bg-mark-tint`, `shadow-lift`, `shadow-pop`, `text-ink`, `text-ink-muted`, `text-panel`, `bg-panel text-panel-ink`, `text-success`, `text-danger`, `text-warn`, and `bg-primary text-primary-foreground` for the accent.

New colours belong in the semantic layer, derived from brand tokens, never hard-coded in a component.

Focus is global: every focusable element gets the accent ring with a 1px ink edge (`:focus-visible` in `globals.css`). Don't add `outline-none` or your own focus styles.

## Layout of a screen
Signed-in pages render inside the shell (`src/app/(admin)/layout.tsx`), in a 1080px column, wrapped by `template.tsx` (the page fade).
- **List:** `<div className="grid gap-6">`, then `PageHeader` (title, one-line description, primary "New …" action with a `Plus` icon), `FlashNotice`, `DataTable` with an `EmptyState` and a `footer` (count and pager).
- **Create/edit:** `FormPage` inside `ActionForm`: back link, title, Cancel and Save top right, then Cards. A danger zone (delete) is a `DeleteCard` after the main form.
- **Detail with sections:** `Tabs` under the header (`FormPage tabs={…}`), one view per `?tab=`.

## Navigation (`src/app/(admin)/nav.ts`)
`NAV` is one list, in sidebar order: `{ href, label, perms, group, icon }`. `group` is `"Catalog" | "Sales" | "Team" | "Settings" | null`; consecutive items with the same group form that group. An item shows when the user has any of its `perms`, and `firstSection()` lands a user on the first item they can open (Dashboard needs `orders.view`). Unbuilt sections render the placeholder page `(admin)/[section]`; a real folder such as `(admin)/products` replaces it.

## Components (`src/components/ui/`)

**PageHeader**: optional back link, h1, optional description, actions on the right (primary last).
```tsx
<PageHeader title="Staff" description="People who can log in to this admin" actions={newStaff} />
```

**FormPage**: the create/edit layout. Without `side` it is one 640px column (`wide` makes it full width, for a form with a wide table); with `side` a main column plus a 320px side column from 1024px up.
```tsx
<ActionForm action={formAction}>
  <FormPage
    back={{ href: "/products", label: "Products" }}
    title={product ? product.name : "New product"}
    actions={<>
      <Link href="/products" className={buttonVariants()}>Cancel</Link>
      <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">Save changes</Button>
    </>}
    side={<Card title="Status">…</Card>}
  >
    {state.error && <Notice tone="danger">{state.error}</Notice>}
    <Card title="Details">…</Card>
  </FormPage>
</ActionForm>
```

**Card**: title, optional `actions` (a link or a short muted note, right of the title), body. The body is padded with a 16px gap; `flush` drops the padding for an edge-to-edge table.
```tsx
<Card title="Roles"><Checkbox label="Owner" help="Everything" name="roles" value="Owner" /></Card>
<Card title="Permissions" actions={<p className="text-[13px] text-ink-muted">Manage includes view.</p>} flush><table>…</table></Card>
```

**Tabs**: server-rendered links driven by `?tab=`; the current one has `aria-current="page"`. Works without JavaScript and doesn't replay the page fade.
```tsx
const TABS = [{ id: "details", label: "Details" }, { id: "permissions", label: "Permissions" }];
const { tab } = await searchParams;
<FormPage tabs={<Tabs path={`/staff/${id}`} tabs={TABS} current={tab} />} …>
{currentTab(TABS, tab) === "details" ? … : …}
```

**Button** (`primary` | `secondary` (default) | `danger` | `ghost`, size `md` 36px | `sm` 30px). For links, use `buttonVariants`.
```tsx
<Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">Save changes</Button>
<Link href="/products" className={buttonVariants({ variant: "secondary" })}>Cancel</Link>
```

**Field / Input**: label above, optional help, optional error (sets `aria-invalid` and `aria-describedby`).
```tsx
<Field label="Name" name="name" required help="Shown to customers." />
```

**SelectField / TextareaField** (`field.tsx`): the same label, help and error as Field, around a native `<select>` or `<textarea>`. Both work without JavaScript. To show a field only for one choice with no JavaScript, wrap it in `group` and use `hidden group-has-[option[value=X]:checked]:block` (the attribute form's Options box).

**MoveButtons** (`src/components/move-buttons.tsx`): Move up / Move down for a row of an ordered list. Each button is its own form posting the whole sibling order (`ids`) with the row swapped, so reordering works without JavaScript. In a table next to `rowHref`, give its column `relative z-10`.

**Checkbox**: with `label` (and optional `help`), or bare with an `aria-label` inside a table cell. A box held on by another choice is `aria-disabled` (not `disabled`, which renders too faint) with `aria-describedby` pointing at the visible reason, as the role editor does for View under Manage.
```tsx
<Checkbox label="Blocked" help="Blocked staff can't log in." name="isBlocked" defaultChecked={staff.isBlocked} />
```

**StatusDot** (`success` (default) | `danger` | `warn` | `idle`): `<StatusDot tone="danger">Blocked</StatusDot>`

**Badge**: a small neutral label, e.g. role names in a table or "Locked": `<Badge>Locked</Badge>`

**Avatar**: initials in a tinted circle, beside the name: `<Avatar name={u.fullName} />`

**DataTable**: server-rendered, in a card; the table scrolls inside the card on small screens. `rowHref` makes the whole row open the detail page; the first column becomes the link. `suffix` puts something after a cell's content. `footer` sits under the table.
```tsx
<DataTable
  rows={data.items}
  rowKey={(p) => p.id}
  rowHref={(p) => `/products/${p.id}`}
  columns={[
    { header: "Product", cell: (p) => p.name, suffix: (p) => p.isDraft && <Badge>Draft</Badge> },
    { header: "Status", cell: (p) => <StatusDot>Active</StatusDot> },
    { header: "Price", className: "text-right tabular-nums", cell: (p) => p.price },
  ]}
  empty={<EmptyState action={newProduct}>Add your first product to start selling.</EmptyState>}
  footer={<span>1–20 of 84</span>}
/>
```
`bare` drops the table's own card frame, for a table inside a `<Card title=… flush>` (the dashboard's Low stock, a customer's Orders).

**Facts / Sums** (`facts.tsx`): `Facts` is label and value rows in a side card (`[["Email", c.email], ["Phone", c.phone]]`, empty values left out). `Sums` is the right-aligned money lines under a table (`[["Subtotal", money(x)], ["Total", money(y), true]]`; `true` makes the line bold).

**Detail screens with actions, no Save** (the order page): each card is its own `ActionForm` bound to one Server Action (`changeStatus.bind(null, number)`), which redirects back with `withFlash(path, …)` on success (it adds `&saved=` when the path has a query) and returns `{error, field, values}` on failure, so the form shows the reason and, without JavaScript, what was typed. Give such a form a `key` that changes with the data (`payments.length`) so it starts empty after a success. A confirmation step that must work without JavaScript is a URL (`?cancel=1`) that swaps a card for the confirming form, with a "Keep …" link back.

**Row actions and `rowHref` (caveat):** the row link's `::after` overlay covers the whole row, so it takes every click in the row, including clicks on buttons, links and inputs in other cells. For a row action (e.g. "Remove" in a collection's product list):
- preferred: leave out `rowHref` and link the name explicitly in its cell, so nothing overlays the action;
- or keep `rowHref` and lift the action's cell above the overlay with `className: "relative z-10"` on that column (never on the first column: a positioned first cell would become the overlay's box). The lifted cell, padding included, no longer opens the row.

**DeleteCard** (`src/components/delete-card.tsx`): the danger zone. Pass the **bound Server Action** (`deleteCategory.bind(null, id)`), never a client closure: it goes straight to `useActionState`, so the form is a real POST and deleting (and the API's 409 reason) works without JavaScript.
```tsx
{onDelete && <DeleteCard action={onDelete} label="Delete category" help="Move its sub-categories elsewhere first." />}
```

**RichTextField / RichTextView** (`src/components/rich-text.tsx`): a description field. Server HTML (and no JavaScript) is a plain `<textarea name>` of HTML; after hydration a toolbar (bold, italic, heading, lists, link, clear) edits a box that writes back into the hidden textarea. Only the tags the API keeps are offered; the API sanitises anyway. `RichTextView` shows saved HTML read-only.

**Intent buttons** (the product form): a form that grows or changes shape (add a row, a new product type, an upload) posts the whole form with `name="intent" value="add-variant"` (`formNoValidate`), and the action returns the parsed values as state, so the page re-renders with them, with or without JavaScript. `ActionForm` includes the pressed button in its data and its `onData` sees the data first (to show the right button as pending). A select or file input that submits on change does so with `form.requestSubmit(hiddenIntentButton)`; without JavaScript a `<noscript>` button does the same. Put such hidden buttons after Save, which must stay the form's first submit button (Enter submits the first one).

**Lists that save at once inside a form** (a collection's products): forms can't nest, so each row button names a small hidden form rendered after the main one, `<Button type="submit" form="cp-remove-…">`. Each small form posts the whole new order (`ids`). See `collections/[id]/page.tsx`; `CollectionForm` takes the list card as `children` so it sits in the main column.

**Wide tables in a form:** grids around a scrolling table need `grid-cols-1` (`minmax(0, 1fr)`) so the table scrolls inside its card instead of widening the page (`FormPage` does this). A `sr-only` element inside a scrolling box needs a `relative` ancestor inside it, or it escapes and widens the page.

**Failures of plain form posts** (reorder buttons, bulk status): the action redirects with `withFailure(path, response.status)` (`lib/flash.ts`) and the page shows `failureMessage(searchParams.failed)` in a danger `Notice`. A 403 reads as a permission problem. Form actions pass the status to `formError(error, response.status)` for the same reason.

**EmptyState**: one sentence that says what to do, plus the primary action.

**Notice** (`neutral` | `danger` (role=alert)): form errors and facts about the page. `{state.error && <Notice tone="danger">{state.error}</Notice>}`

**Flash after a save**: the Server Action calls `redirect(withFlash("/products", "product-created"))` (add the message to `src/lib/flash.ts`). The list page renders `<FlashNotice message={flashMessage(searchParams.saved)} />`, which shows a `Toast` and drops `?saved=` from the URL.

## Motion wrappers (`src/components/motion/`, client only)
Each honours `prefers-reduced-motion` and never hides server-rendered content.
- **`NavPillGroup` / `NavPill` / `NavPillFrame`**: the sliding nav selection. `NavPill` sits inside the current item; `NavPillGroup` gives each nav instance its own layout group; `NavPillFrame` is the fixed sidebar frame (`layoutScroll`, so page scroll doesn't skew the slide).
- **`FadeIn`**: wraps every page (`(admin)/template.tsx`). Fades in, opacity only, once per path, after the content has arrived. A transform here would make the page the containing block of fixed children.
- **`Toast`**: `<Toast>Role created.</Toast>`. Fixed at the bottom right, role=status. It fades and rises in, then leaves after 4 seconds. Without JavaScript it simply stays.

The mobile menu (`(admin)/mobile-menu.tsx`) is a native `<details>`. JavaScript adds closing on Escape and on an outside click, and the fade and rise when it opens.
