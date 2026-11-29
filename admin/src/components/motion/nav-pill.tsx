"use client";

import { useId, type ReactNode } from "react";
import { LayoutGroup, MotionConfig, motion } from "motion/react";

// The selected nav item's pill, which slides between items (spec 7.3). It is rendered in the server HTML at its
// resting place, so it shows without JavaScript; Motion only animates the move. Reduced motion: it jumps.

const EASE = [0.2, 0.7, 0.2, 1] as const;

/** One nav list's pills. Each instance (sidebar, mobile menu) gets its own layout group, so they animate apart. */
export function NavPillGroup({ children }: { children: ReactNode }) {
  const id = useId();
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.28, ease: EASE }}>
      <LayoutGroup id={id}>{children}</LayoutGroup>
    </MotionConfig>
  );
}

/** The pill itself: put it inside the current item (`position: relative`), before the item's content. */
export function NavPill() {
  return (
    <motion.span layoutId="pill" data-nav-pill className="absolute inset-0 rounded-lg border border-line bg-surface shadow-lift">
      <span className="absolute top-[9px] bottom-[9px] -left-px w-[3px] rounded-r-[3px] bg-panel" />
    </motion.span>
  );
}

/**
 * A fixed frame for a nav that holds a pill. layoutScroll tells Motion its contents don't move with the page scroll;
 * otherwise the pill's slide starts off by however far the previous page was scrolled.
 */
export function NavPillFrame({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <motion.div layoutScroll className={className}>
      {children}
    </motion.div>
  );
}
