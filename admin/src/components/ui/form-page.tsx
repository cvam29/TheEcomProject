import type { ComponentProps, ReactNode } from "react";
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
    <div className={cn("grid grid-cols-1 gap-6", !side && !wide && "max-w-[640px]")}>
      <PageHeader {...header} />
      {tabs}
      {side ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="grid grid-cols-1 gap-6">{children}</div>
          {/* From 1024px up the side column stays in view while the main column scrolls; a side taller than the
              viewport scrolls on its own so nothing is cut off. */}
          <div className="grid grid-cols-1 gap-6 lg:sticky lg:top-8 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:overscroll-contain">
            {side}
          </div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
