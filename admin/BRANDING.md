# Branding a fork

A store fork changes how the admin looks by editing two files. Leave component code and `globals.css` alone.

1. **Colours:** edit `src/brand/brand.css`.

   | Token | Used for | Default |
   |---|---|---|
   | `--brand-panel` | store mark, the bar on the selected nav item, the current tab's underline, ticked checkboxes, links, avatar text, and the login panel | `#1f3a5f` |
   | `--brand-panel-ink` | text on the store mark and the login panel | `#f5f7fa` |
   | `--brand-accent` | primary buttons and the focus ring (nothing else) | `#f2b33d` |
   | `--brand-accent-ink` | text on primary buttons (and, mixed in, their border and hover) | `#1d2433` |
   | `--brand-canvas` | page background; mixed with the ink for the sidebar rail | `#f5f7fa` |
   | `--brand-ink` | body text; also feeds the rail, hairlines and hover tint | `#1d2433` |

   Use 3- or 6-digit hex values; the contrast check reads only those.

   The sidebar is a pale rail derived from the canvas and ink, so the panel colour is not a background there: it is a marker and text colour. It must reach 4.5:1 on white and on the rail, and the panel ink must reach 4.5:1 on the panel (the store mark).
2. **Name, font, logo:** edit `src/brand/index.ts`.
   - `appName`: shown in the browser tab, and in place of the store name when the API is down.
   - `font`: any `next/font` font with `variable: "--font-brand"`. The store name in the sidebar is set at normal width. The login panel and the initials in the store mark are set condensed, so a variable font with a `wdth` axis looks best there. Without one, they render at normal width.
   - `logo` (optional): put the file in `public/brand/` and set `logo: "/brand/logo.svg"`. It replaces the initials mark beside the store name in the sidebar and mobile top bar, and shows on the login panel. Leave it out to get the initials mark (the first letters of the store name).
3. **Check contrast:** `pnpm --dir admin check:brand`. It prints every pair with its WCAG ratio and exits non-zero if one fails. `pnpm test:e2e` runs it first. The pairs (spec 7.3):
   - panel on white (`--surface`), on the rail and on the avatar tint, at least 4.5:1;
   - panel ink on panel, and accent ink on accent, at least 4.5:1;
   - ink and ink-muted on the canvas, on white and on the rail, at least 4.5:1;
   - the focus ring: the accent at 3:1 on the canvas, or the ring's 1px ink edge carries it.

   For example, a light blue panel (`--brand-panel: #6b8fbf;`) fails, because links and the selected marker would be too faint on white and on the rail:
   ```
   FAIL  panel on surface                          3.33:1  (needs 4.5)
   FAIL  panel on rail                             2.89:1  (needs 4.5)
   FAIL  panel on mark-tint                        3.01:1  (needs 4.5)
   FAIL  panel-ink on panel                        3.10:1  (needs 4.5)
   pass  ink on rail                              13.45:1  (needs 4.5)
   …
   Brand check failed: adjust src/brand/brand.css.
   ```
   Darken it until every line passes.

The store name itself is not part of the brand. It comes from the API (`Store__Name`, served by `GET /store/settings`).

See `DESIGN.md` for how the tokens feed the components.
