"use client";

import { useRef, type ReactNode } from "react";
import { animate, stagger } from "motion/react";
import { EASE, useArrival } from "./page-enter";

/**
 * The order progress (spec §7.2): each finished step's bar fills, one after the other, when the page arrives by a
 * client-side navigation (after Place order). The server HTML shows the bars full; nothing under reduced motion.
 */
export function StepsFill({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);
  useArrival(() => {
    const bars = [...(ref.current?.querySelectorAll("i") ?? [])];
    if (bars.length) animate(bars, { scaleX: [0, 1] }, { duration: 0.4, ease: EASE, delay: stagger(0.12, { startDelay: 0.2 }) });
  });
  return (
    <ol ref={ref} className="steps">
      {children}
    </ol>
  );
}
