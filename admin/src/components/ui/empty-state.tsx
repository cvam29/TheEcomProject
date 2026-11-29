import type { ReactNode } from "react";

/** In place of an empty list: one sentence that says what to do, plus the primary action that does it. */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-line bg-surface px-5 py-10 text-center shadow-lift">
      <p className="max-w-[60ch] text-ink-muted">{children}</p>
      {action}
    </div>
  );
}
