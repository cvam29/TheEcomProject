"use client";

import { useRef, type ReactNode } from "react";
import { animate } from "motion/react";
import { EASE, useArrival } from "./page-enter";

/**
 * The home page's one composed moment (spec §7.2): the tub settles, its label panel slides in beside it, then the
 * label's rule is drawn. Same rules as PageEnter: client navigations only, never hidden in the server HTML.
 */
export function HeroMoment({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useArrival(() => {
    const el = ref.current;
    const tub = el?.querySelector("svg, img");
    const facts = el?.querySelector(".facts");
    const bar = el?.querySelector(".facts .bar");
    if (tub) animate(tub, { y: [12, 0] }, { duration: 0.4, ease: EASE, delay: 0.1 });
    if (facts) animate(facts, { opacity: [0, 1], x: [16, 0] }, { duration: 0.4, ease: EASE, delay: 0.2 });
    if (bar) animate(bar, { scaleX: [0, 1] }, { duration: 0.4, ease: EASE, delay: 0.4 });
  });
  return (
    <div ref={ref} className="contents">
      {children}
    </div>
  );
}
