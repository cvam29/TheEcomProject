"use client";

import { useLayoutEffect, useRef } from "react";
import { animate } from "motion/react";
import { EASE, reducedMotion } from "./page-enter";

// Indian grouping like lib/money's inr (which is server-only): whole amounts without decimals, others with two.
const show = (n: number, prefix: string) =>
  prefix + n.toLocaleString("en-IN", Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * A figure that counts from its old value to its new one when it changes (cart totals, the header count, a
 * variant's price). The server HTML holds the final figure; under reduced motion it just changes. A layout effect,
 * so the old figure is back before the browser paints and the new one never flashes first.
 */
export function CountTo({ value, prefix = "" }: { value: number; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useLayoutEffect(() => {
    const from = prev.current;
    prev.current = value;
    const el = ref.current;
    if (!el || from === value || reducedMotion()) return;
    el.textContent = show(from, prefix);
    const run = animate(from, value, {
      duration: 0.3,
      ease: EASE,
      onUpdate: (v) => (el.textContent = show(Math.round(v), prefix)),
      onComplete: () => (el.textContent = show(value, prefix)),
    });
    return () => run.stop();
  }, [value, prefix]);
  return <span ref={ref}>{show(value, prefix)}</span>;
}
