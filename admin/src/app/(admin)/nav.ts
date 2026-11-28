// Sidebar items. Each shows when the user has any of its permissions. Later modules replace the placeholders.
export const NAV: { href: string; label: string; perms: string[] }[] = [
  { href: "/", label: "Dashboard", perms: ["orders.view"] },
  { href: "/products", label: "Products", perms: ["products.view", "products.manage"] },
  { href: "/inventory", label: "Inventory", perms: ["products.view", "products.manage"] },
  { href: "/categories", label: "Categories", perms: ["categories.view", "categories.manage"] },
  { href: "/attributes", label: "Attributes", perms: ["settings.manage"] },
  { href: "/discounts", label: "Discounts", perms: ["discounts.view", "discounts.manage"] },
  { href: "/orders", label: "Orders", perms: ["orders.view", "orders.manage"] },
  { href: "/customers", label: "Customers", perms: ["customers.view", "customers.manage"] },
  { href: "/staff", label: "Staff", perms: ["staff.manage"] },
  { href: "/roles", label: "Roles", perms: ["staff.manage"] },
];

/** Where a user lands: the first nav item they can access ("/" if they can see the Dashboard). */
export const firstSection = (permissions: string[]) => NAV.find((i) => i.perms.some((p) => permissions.includes(p)))?.href;
