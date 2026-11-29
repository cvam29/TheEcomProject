"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGroup, MotionConfig, motion } from "motion/react";

export type NavGroup = { label?: string; items: { href: string; label: string; icon: ReactNode }[] };

/**
 * The sidebar's frame, fixed to the viewport. layoutScroll on a fixed element tells Motion its contents don't move
 * with the page scroll; otherwise the pill's slide starts off by however far the previous page was scrolled.
 */
export function Rail({ children }: { children: ReactNode }) {
  return (
    <motion.div layoutScroll className="fixed inset-y-0 left-0 flex w-[247px] flex-col p-3">
      {children}
    </motion.div>
  );
}

/**
 * Sidebar / mobile-menu links, grouped. The current section gets aria-current="page" and the white pill,
 * which slides between items (it is in the server HTML, so it also shows without JavaScript).
 */
export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const id = useId(); // the sidebar and the mobile menu are both mounted: each animates its own pill
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.28, ease: [0.2, 0.7, 0.2, 1] }}>
      <LayoutGroup id={id}>
        {/* -m-2 with p-2: room for focus rings inside the scroll box, without moving the items. */}
        <nav aria-label="Main" className="-m-2 min-h-0 flex-1 overflow-y-auto p-2 text-sm">
          {groups.map((g, n) => (
            <div key={g.label ?? n}>
              {g.label && (
                <p id={`${id}-${n}`} className="px-2 pt-5 pb-1.5 text-xs text-ink-muted">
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
                        {current && (
                          <motion.span
                            layoutId="pill"
                            data-nav-pill
                            className="absolute inset-0 rounded-lg border border-line bg-surface shadow-lift"
                          >
                            <span className="absolute top-[9px] bottom-[9px] -left-px w-[3px] rounded-r-[3px] bg-panel" />
                          </motion.span>
                        )}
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
      </LayoutGroup>
    </MotionConfig>
  );
}
