import {
  FolderTree,
  GalleryVerticalEnd,
  House,
  Layers,
  Mail,
  Package,
  Receipt,
  ShieldCheck,
  Star,
  TicketPercent,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavGroupName = "Catalog" | "Sales" | "Team" | "Settings" | null;

// Sidebar items, in sidebar order; an item shows when the user has any of its permissions. Later modules replace the
// placeholders. The same order decides where a user lands (firstSection): Dashboard needs orders.view, so anyone
// without it lands on the first other item they have.
export const NAV: { href: string; label: string; perms: string[]; group: NavGroupName; icon: LucideIcon }[] = [
  { href: "/", label: "Dashboard", perms: ["orders.view"], group: null, icon: House },
  { href: "/products", label: "Products", perms: ["products.view", "products.manage"], group: "Catalog", icon: Package },
  { href: "/categories", label: "Categories", perms: ["categories.view", "categories.manage"], group: "Catalog", icon: FolderTree },
  { href: "/collections", label: "Collections", perms: ["products.view", "products.manage"], group: "Catalog", icon: GalleryVerticalEnd },
  { href: "/reviews", label: "Reviews", perms: ["products.view", "products.manage"], group: "Catalog", icon: Star },
  { href: "/product-types", label: "Product types", perms: ["settings.manage"], group: "Catalog", icon: Layers },
  { href: "/orders", label: "Orders", perms: ["orders.view", "orders.manage"], group: "Sales", icon: Receipt },
  { href: "/customers", label: "Customers", perms: ["customers.view", "customers.manage"], group: "Sales", icon: Users },
  { href: "/discounts", label: "Discounts", perms: ["discounts.view", "discounts.manage"], group: "Sales", icon: TicketPercent },
  { href: "/staff", label: "Staff", perms: ["staff.manage"], group: "Team", icon: UserCog },
  { href: "/roles", label: "Roles", perms: ["staff.manage"], group: "Team", icon: ShieldCheck },
  { href: "/email-templates", label: "Email templates", perms: ["settings.manage"], group: "Settings", icon: Mail },
];

/** Where a user lands: the first nav item they can access (Dashboard if they have orders.view). */
export const firstSection = (permissions: string[]) => NAV.find((i) => i.perms.some((p) => permissions.includes(p)));
