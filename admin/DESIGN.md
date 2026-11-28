# Admin design system

## Token layers
1. **Brand** (`src/brand/brand.css`, `src/brand/index.ts`): six colours, the app name, the font and an optional logo. Forks edit only this layer (see `BRANDING.md`).
2. **Semantic** (`src/app/globals.css`, not fork-edited): `--surface` #fff, `--canvas`, `--ink`, `--ink-muted` #5b6678, `--border` #d9dfe8, `--danger`/`--danger-tint`, `--success`/`--success-tint`, `--focus`. shadcn's variables (`--primary`, `--ring`, `--background`, `--muted`, `--border`, `--input`, `--sidebar*`, …) map onto these, so a shadcn component added later follows the brand.
3. **Tailwind utilities**: `bg-panel text-panel-ink`, `bg-canvas`, `bg-surface`, `text-ink`, `text-ink-muted`, `border-border`, `text-danger`, `bg-success-tint`, … and `bg-primary text-primary-foreground` for the accent.

Focus is global: every focusable element gets the accent ring with a 1px ink edge (`:focus-visible` in `globals.css`). Don't add `outline-none` or your own focus styles.

Type (Archivo): page title 1.75rem/700 (`PageHeader`), section title 1.125rem/600 (`FormSection`), body 1rem, small 0.875rem. Radii: inputs and buttons 8px (`rounded-lg`), containers 12px (`rounded-xl`), tables 8px, badges full. No shadows (a 1px border instead), no gradients, no card grids.

## Components (`src/components/ui/`)
Signed-in pages render inside the shell (`src/app/(admin)/layout.tsx`). Wrap a page's content in `<div className="space-y-6">`.

**PageHeader**: h1, optional description, actions on the right.
```tsx
<PageHeader title="Products" description="Everything the store sells." actions={<Link href="/products/new" className={buttonVariants({ variant: "primary" })}>New product</Link>} />
```

**Button** (`primary` | `secondary` (default) | `danger` | `ghost`, size `md` 40px | `sm` 32px). For links, use `buttonVariants`.
```tsx
<Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">Save changes</Button>
<Link href="/products" className={buttonVariants({ variant: "secondary" })}>Cancel</Link>
```

**Field / Input / FormSection**: label above, optional help, optional error (sets `aria-invalid` and `aria-describedby`).
```tsx
<FormSection title="Details">
  <Field label="Name" name="name" required help="Shown to customers." />
</FormSection>
```
`error="…"` shows a message under one field. Today's actions return a single form-level `error`, shown in a danger `Notice`.

**Checkbox**: with `label` (and optional `help`), or bare with an `aria-label` inside a table cell.
```tsx
<Checkbox label="Blocked" help="Blocked staff can't log in." name="isBlocked" defaultChecked={staff.isBlocked} />
```

**DataTable**: server-rendered; scrolls inside its own container on small screens. `rowHref` makes the whole row open the detail page; the first column becomes the link. `suffix` puts something after a cell's content, outside the link.
```tsx
<DataTable
  rows={data.items}
  rowKey={(p) => p.id}
  rowHref={(p) => `/products/${p.id}`}
  columns={[
    { header: "Name", cell: (p) => p.name, suffix: (p) => p.isDraft && <Badge>Draft</Badge> },
    { header: "Price", cell: (p) => p.price },
  ]}
  empty={<EmptyState action={newProduct}>No products yet. Add the first one to start selling.</EmptyState>}
/>
```

**Badge** (`neutral` | `success` | `danger`): `<Badge tone="success">Active</Badge>`

**EmptyState**: one sentence that says what to do, plus the primary action. See the DataTable example.

**Notice** (`neutral` | `success` (role=status) | `danger` (role=alert)): `{state.error && <Notice tone="danger">{state.error}</Notice>}`

**Flash after a save**: the Server Action calls `redirect(withFlash("/products", "product-created"))` (add the message to `src/lib/flash.ts`). The list page renders `<FlashNotice message={flashMessage(searchParams.saved)} />` under its PageHeader.

## Rules for new screens (M2 onwards)
- List screen: `PageHeader` with the primary action, then `FlashNotice`, then `DataTable` with an `EmptyState`.
- Form screen: `PageHeader`, a form no wider than 560px (`max-w-[560px]`) built from `FormSection` + `Field`/`Checkbox`, then a primary submit and a secondary Cancel link. Forms use `useActionState` + `ActionForm` (works before hydration).
- The accent appears only on the one primary action per screen, the focus ring and the active nav item.
- Empty states say what to do next, in one sentence.
- Copy: sentence case, active verbs ("Create product", "Save changes"), pending labels in -ing form ("Saving…"). No all-caps, no eyebrow labels above headings, no arrows on buttons, no middle-dot strings.
- New colours belong in the semantic layer, derived from brand tokens, never hard-coded in a component.
