// WCAG 2.x contrast check for the brand tokens (pnpm check:brand). Exits 1 if any pair fails.
// Reads hex colours from src/brand/brand.css (fork-edited) and src/app/globals.css (semantic layer).
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const brandCss = read("src/brand/brand.css");
const globalsCss = read("src/app/globals.css");

const tokens = {};
for (const css of [globalsCss, brandCss])
  for (const [, name, hex] of css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\b/gi)) tokens[name] = hex;

const rgb = (hex) => {
  const h = hex.slice(1).replace(/^(.)(.)(.)$/, "$1$1$2$2$3$3");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const luminance = (c) =>
  c.map((v) => v / 255).map((s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)).reduce((sum, s, i) => sum + s * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (a, b, share) => a.map((v, i) => Math.round(v * share + b[i] * (1 - share)));

const need = (name) => {
  if (!tokens[name]) {
    console.error(`Missing --${name} (expected a #hex value in brand.css or globals.css)`);
    process.exit(1);
  }
  return rgb(tokens[name]);
};
const panel = need("brand-panel"), panelInk = need("brand-panel-ink"), accent = need("brand-accent");
const accentInk = need("brand-accent-ink"), canvas = need("brand-canvas"), ink = need("brand-ink");
const inkMuted = need("ink-muted"), surface = need("surface");

// Derived surfaces, mixed with the same percentages globals.css uses for --rail and --mark-tint.
const share = (token) => {
  const m = globalsCss.match(new RegExp(String.raw`--${token}:\s*color-mix\(in srgb, var\(--[\w-]+\) (\d+)%`));
  if (!m) {
    console.error(`Missing --${token} (expected a color-mix(in srgb, var(...) N%, ...) in globals.css)`);
    process.exit(1);
  }
  return m[1] / 100;
};
const rail = mix(ink, canvas, share("rail")), markTint = mix(panel, surface, share("mark-tint"));

// Spec 7.3 pairs. The panel colour is text, links, ticks and the selected marker on white and on the rail; panel-ink
// sits on the store mark; accent-ink on the one primary button; ink and ink-muted on every surface.
const checks = [
  ["panel on surface", ratio(panel, surface), 4.5],
  ["panel on rail", ratio(panel, rail), 4.5],
  ["panel on mark-tint", ratio(panel, markTint), 4.5],
  ["panel-ink on panel", ratio(panelInk, panel), 4.5],
  ["ink on rail", ratio(ink, rail), 4.5],
  ["ink-muted on rail", ratio(inkMuted, rail), 4.5],
  ["accent-ink on accent", ratio(accentInk, accent), 4.5],
  ["ink on canvas", ratio(ink, canvas), 4.5],
  ["ink on surface", ratio(ink, surface), 4.5],
  ["ink-muted on canvas", ratio(inkMuted, canvas), 4.5],
  ["ink-muted on surface", ratio(inkMuted, surface), 4.5],
];

let failed = false;
const line = (label, r, min, ok) => console.log(`${ok ? "pass" : "FAIL"}  ${label.padEnd(40)} ${r.toFixed(2).padStart(5)}:1  (needs ${min})`);
for (const [label, r, min] of checks) {
  line(label, r, min, r >= min);
  failed ||= r < min;
}

// The focus ring is accent with a 1px ink edge. It passes if the accent alone reaches 3:1 on the canvas,
// or if globals.css still draws the ink edge and ink reaches 3:1 on the canvas.
const accentOnCanvas = ratio(accent, canvas);
const inkEdge = /:focus-visible\s*{[^}]*box-shadow:[^;]*var\(--ink\)/.test(globalsCss);
if (accentOnCanvas >= 3) line("accent on canvas (focus ring)", accentOnCanvas, 3, true);
else if (inkEdge && ratio(ink, canvas) >= 3)
  console.log(`pass  ${"accent on canvas (focus ring)".padEnd(40)} ${accentOnCanvas.toFixed(2).padStart(5)}:1  (below 3; the ring's ink edge carries it at ${ratio(ink, canvas).toFixed(2)}:1)`);
else {
  line("accent on canvas (focus ring, no ink edge)", accentOnCanvas, 3, false);
  failed = true;
}

console.log(failed ? "\nBrand check failed: adjust src/brand/brand.css." : "\nBrand check passed.");
process.exit(failed ? 1 : 0);
