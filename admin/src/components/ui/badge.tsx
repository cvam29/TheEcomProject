import type { ReactNode } from "react";

/** A small neutral label: a role name in a table, "Locked" next to a title. Status uses StatusDot, not this. */
export function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-[22px] items-center rounded-md border border-line bg-surface px-2 text-xs whitespace-nowrap">
      {children}
    </span>
  );
}
