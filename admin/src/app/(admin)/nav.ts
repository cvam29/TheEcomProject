import { Boxes, FolderTree, House, Layers, Package, Receipt, ShieldCheck, TicketPercent, UserCog, Users, type LucideIcon } from "lucide-react";

// Sidebar items. Each shows when the user has any of its permissions. Later modules replace the placeholders.
// The array order decides where a user lands (firstSection); how the sidebar groups them is NAV_GROUPS below.
export const NAV: { href: string; label: string; perms: string[]; icon: LucideIcon }[] = [
  { href: "/", label: "Dashboard", perms: ["orders.view"], icon: House },
  { href: "/products", label: "Products", perms: ["products.view", "products.manage"], icon: Package },
  { href: "/inventory", label: "Inventory", perms: ["products.view", "products.manage"], icon: Boxes },
  { href: "/categories", label: "Categories", perms: ["categories.view", "categories.manage"], icon: FolderTree },
  { href: "/attributes", label: "Attributes", perms: ["settings.manage"], icon: Layers },
  { href: "/discounts", label: "Discounts", perms: ["discounts.view", "discounts.manage"], icon: TicketPercent },
  { href: "/orders", label: "Orders", perms: ["orders.view", "orders.manage"], icon: Receipt },
  { href: "/customers", label: "Customers", perms: ["customers.view", "customers.manage"], icon: Users },
  { href: "/staff", label: "Staff", perms: ["staff.manage"], icon: UserCog },
  { href: "/roles", label: "Roles", perms: ["staff.manage"], icon: ShieldCheck },
];

/** Display only: how the sidebar groups and orders the items. A group with no visible items shows nothing. */
export const NAV_GROUPS: { label?: string; hrefs: string[] }[] = [
  { hrefs: ["/"] },
  { label: "Catalog", hrefs: ["/products", "/inventory", "/categories", "/attributes"] },
  { label: "Sales", hrefs: ["/orders", "/customers", "/discounts"] },
  { label: "Team", hrefs: ["/staff", "/roles"] },
  { label: "Settings", hrefs: [] },
];

/** Where a user lands: the first nav item they can access (Dashboard if they have orders.view). */
export const firstSection = (permissions: string[]) => NAV.find((i) => i.perms.some((p) => permissions.includes(p)));
