import type { ReactNode } from "react";

/** Top of every signed-in screen: h1, optional one-line description, actions on the right (the primary action last). */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        <h1 className="text-[1.75rem] leading-tight font-bold break-words">{title}</h1>
        {description && <p className="max-w-[80ch] text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-3">{actions}</div>}
    </header>
  );
}
