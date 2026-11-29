"use client";

import { Suspense, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { usePathname } from "next/navigation";
import { animate } from "motion/react";

// The path whose page has already been shown.
let shown: string | null = null;
const never = () => () => {};

/**
 * Page fade (spec 7.3): the wrapped page fades in once, when its content first appears after the path changes.
 * Search params (tabs, ?saved=) don't replay it, and it waits until the content is in the wrapper.
 * It is started from an effect, so the server HTML never carries opacity: 0: nothing depends on JavaScript to be visible.
 * Opacity only, no rise: a transform here would make it the containing block of fixed children (the saved toast).
 */
export function FadeIn({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={ref} data-page>
        {children}
      </div>
      {/* After the wrapper, so its ref is set when the effect runs. usePathname() needs a boundary: on dynamic
          routes the path isn't known when the shell is prerendered. It renders nothing, so nothing is hidden. */}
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
        animate(el, { opacity: [0, 1] }, { duration: 0.28, ease: [0.2, 0.7, 0.2, 1] });
    }
    watcher.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "hidden"] });
    fade();
    return () => watcher.disconnect();
  }, [pathname, page, hydrating]);
  return null;
}
