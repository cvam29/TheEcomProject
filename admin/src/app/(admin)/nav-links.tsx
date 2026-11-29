"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavPill, NavPillGroup } from "@/components/motion/nav-pill";

export type NavGroup = { label: string | null; items: { href: string; label: string; icon: ReactNode }[] };

/**
 * Sidebar / mobile-menu links, grouped. The current section gets aria-current="page" and the pill
 * (in the server HTML, so it also shows without JavaScript), which slides between items.
 */
export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const id = useId();
  return (
    <NavPillGroup>
      {/* -m-2 with p-2: room for focus rings inside the scroll box, without moving the items. */}
      <nav aria-label="Main" className="-m-2 min-h-0 flex-1 overflow-y-auto p-2 text-sm">
        {groups.map((g, n) => (
          <div key={g.label ?? n}>
            {g.label && (
              <p id={`${id}-${n}`} className="px-2 pt-[22px] pb-2 text-xs leading-5 text-ink-muted">
                {g.label}
              </p>
            )}
            <ul aria-labelledby={g.label ? `${id}-${n}` : undefined} className="space-y-0.5">
              {g.items.map((i) => {
                const current = pathname === i.href || (i.href !== "/" && pathname.startsWith(`${i.href}/`));
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      aria-current={current ? "page" : undefined}
                      // Close the mobile <details> menu once a link is chosen.
                      onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}
                      className={
                        current
                          ? "relative flex h-[34px] items-center gap-2.5 rounded-lg px-2 font-medium text-ink"
                          : "relative flex h-[34px] items-center gap-2.5 rounded-lg px-2 font-medium text-ink-muted transition-colors hover:bg-hover hover:text-ink motion-reduce:transition-none"
                      }
                    >
                      {current && <NavPill />}
                      <span className="relative flex shrink-0">{i.icon}</span>
                      <span className="relative truncate">{i.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </NavPillGroup>
  );
}
