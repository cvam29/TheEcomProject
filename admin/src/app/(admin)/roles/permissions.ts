// Shared by the roles and staff pages (server) and the role editor (client).

/** Matrix rows, in nav order; an area a later module adds goes last. */
const AREAS = ["products", "categories", "discounts", "customers", "orders", "staff", "settings"];

export const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

export const areaOrder = (a: string, b: string) => (AREAS.indexOf(a) + 1 || 99) - (AREAS.indexOf(b) + 1 || 99);

/** Each area once, at its highest level, in matrix order: [["products", "manage"], ["orders", "view"]]. */
export function levels(permissions: string[]) {
  const byArea = new Map<string, string>();
  for (const p of permissions) {
    const [area, level] = p.split(".");
    if (byArea.get(area) !== "manage") byArea.set(area, level);
  }
  return [...byArea].sort(([a], [b]) => areaOrder(a, b));
}

/** "Products: manage, Orders: view" (manage includes view). */
export const summarize = (permissions: string[]) =>
  levels(permissions)
    .map(([area, level]) => `${capitalize(area)}: ${level}`)
    .join(", ");

/** True when `permissions` holds every permission there is (the Owner role). */
export const holdsAll = (permissions: string[], all: string[]) => all.length > 0 && all.every((p) => permissions.includes(p));

/** A role's size in a few words: "Everything", "3 permissions", "No permissions". */
export function countLabel(permissions: string[], all: string[]) {
  const n = permissions.length;
  return holdsAll(permissions, all) ? "Everything" : n === 0 ? "No permissions" : n === 1 ? "1 permission" : `${n} permissions`;
}
