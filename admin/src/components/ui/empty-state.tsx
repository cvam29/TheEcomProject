import type { ReactNode } from "react";

/** In place of an empty list: one sentence that says what to do, plus the primary action that does it. */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border bg-surface px-6 py-12 text-center">
      <p className="max-w-[60ch]">{children}</p>
      {action}
    </div>
  );
}
