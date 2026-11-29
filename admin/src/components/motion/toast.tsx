"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check } from "lucide-react";
import { animate } from "motion/react";

const never = () => () => {};
const EASE = [0.2, 0.7, 0.2, 1] as const;
const STAY_MS = 4000;

/**
 * A short confirmation at the bottom right (role=status). It is in the server HTML fully visible, so without
 * JavaScript it simply stays. With JavaScript it fades and rises in (unless it was already on screen from the server
 * HTML), then fades out after a few seconds. Reduced motion: it appears and leaves without animating.
 */
export function Toast({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  // True on the first render only while hydrating server HTML; kept from that render (it flips to false right after).
  const fromServer = useRef(useSyncExternalStore(never, () => false, () => true));
  // A layout effect, like FadeIn: the entrance starts before the first paint, so there is no one-frame flash.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!still && !fromServer.current) animate(el, { opacity: [0, 1], y: [8, 0] }, { duration: 0.2, ease: EASE });
    const timer = setTimeout(async () => {
      if (!still) await animate(el, { opacity: 0, y: 8 }, { duration: 0.2, ease: EASE });
      setGone(true);
    }, STAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (gone) return null;
  return (
    <div
      ref={ref}
      role="status"
      className="fixed right-4 bottom-4 z-20 flex items-center gap-2.5 rounded-[10px] bg-ink px-3.5 py-2.5 font-medium text-surface shadow-pop sm:right-6 sm:bottom-6"
    >
      <Check aria-hidden size={16} strokeWidth={1.5} className="shrink-0 text-success-bright" />
      {children}
    </div>
  );
}
