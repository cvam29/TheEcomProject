"use client";

import { useEffect, useRef } from "react";
import { animate } from "motion/react";
import { EASE, reducedMotion } from "./page-enter";

// Indian grouping like lib/money's inr (which is server-only): whole amounts without decimals, others with two.
const show = (n: number, prefix: string) =>
  prefix + n.toLocaleString("en-IN", Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * A figure that counts from its old value to its new one when it changes (cart totals, the header count, a
 * variant's price). The server HTML holds the final figure; under reduced motion it just changes.
 */
export function CountTo({ value, prefix = "" }: { value: number; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value || reducedMotion()) return;
    const run = animate(from, value, {
      duration: 0.3,
      ease: EASE,
      onUpdate: (v) => ref.current && (ref.current.textContent = show(Math.round(v), prefix)),
      onComplete: () => ref.current && (ref.current.textContent = show(value, prefix)),
    });
    return () => run.stop();
  }, [value, prefix]);
  return <span ref={ref}>{show(value, prefix)}</span>;
}
