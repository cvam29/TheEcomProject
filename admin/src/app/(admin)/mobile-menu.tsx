"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { animate } from "motion/react";

/**
 * The top bar's menu below 1024px: a native <details>, so it opens and closes without JavaScript.
 * With JavaScript it also closes on Escape (focus goes back to Menu) and on a click outside it,
 * and its panel fades and rises in when opened (not with reduced motion).
 */
export function MobileMenu({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = ref.current!;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !details.open) return;
      details.open = false;
      details.querySelector("summary")?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (details.open && !details.contains(e.target as Node)) details.open = false;
    };
    const onToggle = () => {
      const panel = details.querySelector<HTMLElement>(":scope > :not(summary)");
      if (details.open && panel && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        animate(panel, { opacity: [0, 1], y: [-4, 0] }, { duration: 0.2, ease: [0.2, 0.7, 0.2, 1] });
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    details.addEventListener("toggle", onToggle);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      details.removeEventListener("toggle", onToggle);
    };
  }, []);
  return (
    <details ref={ref} className="group">
      {summary}
      {children}
    </details>
  );
}
