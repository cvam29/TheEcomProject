import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { PageHeader } from "./page-header";

type Props = ComponentProps<typeof PageHeader> & {
  /** Under the header, e.g. <Tabs>. */
  tabs?: ReactNode;
  /** Side column (320px from 1024px up) for status-like settings. Without one the page is a single 640px column. */
  side?: ReactNode;
  /** Full width instead of the single 640px column, for a form with a wide table. */
  wide?: boolean;
  /** The main column: Cards. */
  children: ReactNode;
};

/**
 * A create/edit screen: header with Cancel and Save at the top right (`actions`), so a long form never hides them,
 * then a column of Cards and an optional side column. Render it inside the form (<ActionForm>) so Save submits it.
 */
export function FormPage({ tabs, side, wide, children, ...header }: Props) {
  return (
    // grid-cols-1 (minmax(0, 1fr)) keeps a wide table scrolling inside its card instead of widening the page.
    <div
      className={cn("grid grid-cols-1 gap-6", !side && !wide && "max-w-[640px]")}
      // Where the sticky side column stops: below the pinned header (back link + title + padding), else near the top.
      style={{ "--form-side-top": header.actions ? "6.75rem" : "2rem" } as CSSProperties}
    >
      {/* With actions (Cancel, Save) the header stays pinned, so Save is always in reach on a long form. The canvas
          background hides the cards scrolling under it; -mt/pt keep its resting position unchanged. */}
      {header.actions ? (
        <div className="sticky top-0 z-20 -mt-4 bg-canvas pt-4 pb-2">
          <PageHeader {...header} />
        </div>
      ) : (
        <PageHeader {...header} />
      )}
      {tabs}
      {side ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="grid grid-cols-1 gap-6">{children}</div>
          {/* From 1024px up the side column stays in view, under the pinned header, while the main column scrolls;
              a side taller than the viewport scrolls on its own so nothing is cut off. */}
          <div className="grid grid-cols-1 gap-6 lg:sticky lg:top-[var(--form-side-top)] lg:max-h-[calc(100dvh-var(--form-side-top)-2rem)] lg:overflow-y-auto lg:overscroll-contain">
            {side}
          </div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
