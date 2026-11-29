"use client";

import { Suspense, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { usePathname } from "next/navigation";
import { animate } from "motion/react";

// The path whose page has already been shown.
let shown: string | null = null;
const never = () => () => {};

/**
 * Page fade: a page fades and rises 6px once, when its content first appears after the path changes.
 * Search params don't replay it. The fade waits until the page's content is in the wrapper.
 * It is started from an effect, so the server HTML never carries opacity: 0 (nothing depends on JavaScript to be visible).
 */
export default function Template({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={ref} data-page>
        {children}
      </div>
      {/* After the wrapper, so its ref is set when the effect runs. usePathname() needs a boundary: on dynamic
          routes the path isn't known when the shell is prerendered. */}
      <Suspense fallback={null}>
        <Fade page={ref} />
      </Suspense>
    </>
  );
}

function Fade({ page }: { page: RefObject<HTMLDivElement | null> }) {
  const pathname = usePathname();
  // True only while React hydrates server HTML (the server snapshot); false for a mount after a client navigation,
  // such as the first signed-in page after logging in.
  const hydrating = useSyncExternalStore(never, () => false, () => true);
  useLayoutEffect(() => {
    const el = page.current;
    if (!el || shown === pathname) return;
    if (hydrating) {
      shown = pathname; // already on screen from the server HTML: no fade
      return;
    }
    const watcher = new MutationObserver(fade);
    function fade() {
      if (!el || el.offsetHeight === 0) return; // content not in yet
      watcher.disconnect();
      shown = pathname;
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        animate(el, { opacity: [0, 1], y: [6, 0] }, { duration: 0.28, ease: [0.2, 0.7, 0.2, 1] });
    }
    watcher.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "hidden"] });
    fade();
    return () => watcher.disconnect();
  }, [pathname, page, hydrating]);
  return null;
}
