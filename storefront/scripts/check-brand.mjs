// WCAG 2.x contrast check for the brand tokens (pnpm check:brand). Exits 1 if any pair fails.
// Reads the hex colours from src/brand/brand.css (the file a fork edits).
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/brand/brand.css", import.meta.url), "utf8");
const tokens = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\b/gi)].map(([, name, hex]) => [name, hex]));

const rgb = (name) => {
  if (!tokens[name]) {
    console.error(`Missing --${name} (expected a #hex value in src/brand/brand.css)`);
    process.exit(1);
  }
  const h = tokens[name].slice(1).replace(/^(.)(.)(.)$/, "$1$1$2$2$3$3");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const luminance = (c) =>
  c.map((v) => v / 255).map((s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)).reduce((sum, s, i) => sum + s * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [hi, lo] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Spec 7.2: body text and its muted tone on the page and on white; ink on the haldi saving tag and cart count;
// white text on the ink strip, buttons and footer.
const pairs = [
  ["ink", "chalk"],
  ["muted", "chalk"],
  ["ink", "paper"],
  ["muted", "paper"],
  ["ink", "haldi"],
  ["paper", "ink"],
];

let failed = false;
for (const [fg, bg] of pairs) {
  const r = ratio(fg, bg);
  console.log(`${r >= 4.5 ? "pass" : "FAIL"}  ${`${fg} on ${bg}`.padEnd(20)} ${r.toFixed(2).padStart(5)}:1  (needs 4.5)`);
  failed ||= r < 4.5;
}
console.log(failed ? "\nBrand check failed: adjust src/brand/brand.css." : "\nBrand check passed.");
process.exit(failed ? 1 : 0);
