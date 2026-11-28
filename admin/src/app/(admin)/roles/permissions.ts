// Shared by the roles list (server) and the role editor (client).

/** Matrix rows, in nav order; an area a later module adds goes last. */
const AREAS = ["products", "categories", "discounts", "customers", "orders", "staff", "settings"];

export const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

export const areaOrder = (a: string, b: string) => (AREAS.indexOf(a) + 1 || 99) - (AREAS.indexOf(b) + 1 || 99);

/** One entry per area at its highest level, e.g. "Products: manage, Orders: view" (manage includes view). */
export function summarize(permissions: string[]) {
  const levels = new Map<string, string>();
  for (const p of permissions) {
    const [area, level] = p.split(".");
    if (levels.get(area) !== "manage") levels.set(area, level);
  }
  return [...levels]
    .sort(([a], [b]) => areaOrder(a, b))
    .map(([area, level]) => `${capitalize(area)}: ${level}`)
    .join(", ");
}
