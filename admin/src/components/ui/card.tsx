import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  /** Header title (an h2). Leave out for a card with no header. */
  title?: ReactNode;
  /** Right side of the header: a link, or a short muted note. */
  actions?: ReactNode;
  /** Body without padding, for a table that runs edge to edge. */
  flush?: boolean;
  className?: string;
  children: ReactNode;
};

/** White surface with a hairline border, 12px radius and the one small shadow. The page's unit of grouping. */
export function Card({ title, actions, flush, className, children }: Props) {
  const id = useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className={cn("overflow-hidden rounded-xl border border-line bg-surface shadow-lift", className)}
    >
      {(title || actions) && (
        <header className="flex min-h-[52px] items-center justify-between gap-4 border-b border-line px-5 py-3">
          {title && (
            <h2 id={id} className="text-[15px] font-semibold">
              {title}
            </h2>
          )}
          {actions}
        </header>
      )}
      {flush ? children : <div className="grid gap-4 p-5">{children}</div>}
    </section>
  );
}
