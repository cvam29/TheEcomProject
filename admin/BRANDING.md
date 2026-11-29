# Branding a fork

A store fork changes how the admin looks by editing two files. Leave component code and `globals.css` alone.

1. **Colours:** edit `src/brand/brand.css`.

   | Token | Used for | Default |
   |---|---|---|
   | `--brand-panel` | store mark, the bar on the selected nav item, account avatar text (and the login panel, until it is redesigned) | `#1f3a5f` |
   | `--brand-panel-ink` | text on the store mark and the login panel | `#f5f7fa` |
   | `--brand-accent` | primary buttons and the focus ring (nothing else) | `#f2b33d` |
   | `--brand-accent-ink` | text on primary buttons | `#1d2433` |
   | `--brand-canvas` | page background; mixed with the ink for the sidebar rail | `#f5f7fa` |
   | `--brand-ink` | body text; also feeds the rail, hairlines and hover tint | `#1d2433` |

   Use 3- or 6-digit hex values; the contrast check reads only those.

   The sidebar is a pale rail derived from the canvas and ink, so the panel colour is no longer a background there: it is a marker and text colour. It must reach 4.5:1 on white and on the rail, and the panel ink must reach 4.5:1 on the panel.
2. **Name, font, logo:** edit `src/brand/index.ts`.
   - `appName`: shown in the browser tab, and in place of the store name when the API is down.
   - `font`: any `next/font` font with `variable: "--font-brand"`. The store name in the sidebar is set at normal width. The login panel and the initials in the store mark are set condensed, so a variable font with a `wdth` axis looks best there. Without one, they render at normal width.
   - `logo` (optional): put the file in `public/brand/` and set `logo: "/brand/logo.svg"`. It replaces the initials mark beside the store name in the sidebar and mobile top bar, and shows on the login panel. Leave it out to get the initials mark (the first letters of the store name).
3. **Check contrast:** `pnpm --dir admin check:brand`. It prints every pair with its WCAG ratio and exits non-zero if one fails. `pnpm test:e2e` runs it first.

The store name itself is not part of the brand. It comes from the API (`Store__Name`, served by `GET /store/settings`).

See `DESIGN.md` for how the tokens feed the components.
