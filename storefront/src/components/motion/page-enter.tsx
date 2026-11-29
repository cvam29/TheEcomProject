"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { animate, stagger } from "motion/react";

/** The one curve (spec §7.2). */
export const EASE = [0.22, 1, 0.36, 1] as const;

const never = () => () => {};
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Runs `start` once, when this component arrives on screen by a client-side navigation. Never while hydrating:
 * the server HTML is already complete and visible, so nothing starts hidden and nothing blinks out to animate in.
 * Skipped under prefers-reduced-motion.
 */
export function useArrival(start: () => void) {
  // True only while React hydrates server HTML (the server snapshot).
  const hydrating = useSyncExternalStore(never, () => false, () => true);
  const done = useRef(false);
  const run = useRef(start);
  useLayoutEffect(() => {
    if (done.current) return; // the re-render after hydration, or a strict-mode re-run
    done.current = true;
    if (!hydrating && !reducedMotion()) run.current();
  }, [hydrating]);
}

/**
 * A page's blocks fade and rise 8px once when the path changes, top to bottom, at most six, 50ms apart.
 * Each page renders its blocks as the direct children of PageEnter.
 */
export function PageEnter({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useArrival(() => {
    const blocks = [...(ref.current?.children ?? [])].slice(0, 6);
    if (blocks.length) animate(blocks, { opacity: [0, 1], y: [8, 0] }, { duration: 0.4, ease: EASE, delay: stagger(0.05) });
  });
  return (
    <div ref={ref} className={className} data-page>
      {children}
    </div>
  );
}
