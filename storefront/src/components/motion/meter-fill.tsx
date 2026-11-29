"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { animate } from "motion/react";
import { EASE, reducedMotion } from "./page-enter";

/**
 * The free-delivery bar: `now` of `max`, drawn as `fraction` (the CSS scales the fill by `--p`). When it changes it
 * grows (or shrinks) from where it was. The server HTML holds the final width; under reduced motion it just changes.
 */
export function MeterFill({ now, max, fraction, label }: { now: number; max: number; fraction: number; label: string }) {
  const ref = useRef<HTMLElement>(null);
  const prev = useRef(fraction);
  useLayoutEffect(() => {
    const from = prev.current;
    prev.current = fraction;
    const el = ref.current;
    if (!el || from === fraction || reducedMotion()) return;
    const set = (p: number | null) => (el.style.transform = p === null ? "" : `scaleX(${p})`);
    set(from);
    const run = animate(from, fraction, { duration: 0.3, ease: EASE, onUpdate: set, onComplete: () => set(null) });
    return () => {
      run.stop();
      set(null);
    };
  }, [fraction]);
  return (
    <div className="meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={now}>
      <i ref={ref} style={{ "--p": fraction.toFixed(3) } as CSSProperties} />
    </div>
  );
}
