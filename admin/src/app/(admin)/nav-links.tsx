"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Sidebar / mobile-menu links; the current section gets aria-current="page" and the accent bar. */
export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main">
      <ul>
        {items.map((i) => {
          const current = pathname === i.href || (i.href !== "/" && pathname.startsWith(`${i.href}/`));
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={current ? "page" : undefined}
                // Close the mobile <details> menu once a link is chosen.
                onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}
                className={cn(
                  "relative flex h-10 items-center px-5 hover:bg-sidebar-accent",
                  current
                    ? "font-semibold text-panel-ink before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary"
                    : "text-panel-ink/75 hover:text-panel-ink",
                )}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
