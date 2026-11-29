"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { animate } from "motion/react";
import { EASE, reducedMotion } from "./page-enter";

/**
 * A tile in a colour (`--c`, also in `data-tint`) that blends from the old colour to the new one when it changes
 * (picking a flavour), so the tile and the tub inside it re-colour together. A layout effect, so the new colour
 * never flashes before the blend starts. Under reduced motion it just changes.
 */
export function Tint({ colour, className, children }: { colour: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef(colour);
  useLayoutEffect(() => {
    const from = prev.current;
    prev.current = colour;
    const el = ref.current;
    if (!el || from === colour || reducedMotion()) return;
    const set = (c: string) => el.style.setProperty("--c", c);
    set(from);
    const run = animate(0, 100, {
      duration: 0.3,
      ease: EASE,
      onUpdate: (t) => set(`color-mix(in srgb, ${colour} ${t}%, ${from})`),
      onComplete: () => set(colour),
    });
    return () => {
      run.stop();
      set(colour);
    };
  }, [colour]);
  return (
    <div ref={ref} className={className} data-tint={colour} style={{ "--c": colour } as CSSProperties}>
      {children}
    </div>
  );
}
