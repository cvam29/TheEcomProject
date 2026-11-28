# Branding a fork

A store fork changes how the admin looks by editing two files. Leave component code and `globals.css` alone.

1. **Colours:** edit `src/brand/brand.css`.

   | Token | Used for | Default |
   |---|---|---|
   | `--brand-panel` | sidebar, mobile top bar, login panel | `#1f3a5f` |
   | `--brand-panel-ink` | text on the panel | `#f5f7fa` |
   | `--brand-accent` | primary buttons, focus ring, active nav bar (nothing else) | `#f2b33d` |
   | `--brand-accent-ink` | text on primary buttons | `#1d2433` |
   | `--brand-canvas` | page background | `#f5f7fa` |
   | `--brand-ink` | body text | `#1d2433` |

   Use 3- or 6-digit hex values; the contrast check reads only those.
2. **Name, font, logo:** edit `src/brand/index.ts`.
   - `appName`: shown in the browser tab, and in place of the store name when the API is down.
   - `font`: any `next/font` font with `variable: "--font-brand"`. The store name is set condensed, so a variable font with a `wdth` axis looks best. Without one, the name renders at normal width.
   - `logo` (optional): put the file in `public/brand/` and set `logo: "/brand/logo.svg"`. It shows above the store name in the sidebar and on the login panel. Leave it out for no logo.
3. **Check contrast:** `pnpm --dir admin check:brand`. It prints every pair with its WCAG ratio and exits non-zero if one fails. `pnpm test:e2e` runs it first.

The store name itself is not part of the brand. It comes from the API (`Store__Name`, served by `GET /store/settings`).

See `DESIGN.md` for how the tokens feed the components.
