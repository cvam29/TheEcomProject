import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type Column<T> = {
  header: string; // sentence case: "Name", "Status"
  cell: (row: T) => ReactNode;
  /** Shown after the cell content but outside the row link (e.g. a Badge next to the name). */
  suffix?: (row: T) => ReactNode;
  className?: string; // per-column cell classes, e.g. "max-w-[40ch] truncate"
};

type Props<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** If set, the whole row opens this page (the first column's content becomes the link). */
  rowHref?: (row: T) => string;
  /** Shown instead of the table when there are no rows; usually an <EmptyState>. */
  empty?: ReactNode;
};

/** Server-rendered table. Scrolls inside its own container when wider than the screen. */
export function DataTable<T>({ columns, rows, rowKey, rowHref, empty }: Props<T>) {
  if (rows.length === 0 && empty) return empty;
  return (
    <div className="overflow-x-auto rounded-lg border bg-surface">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b">
            {columns.map((c) => (
              <th key={c.header} scope="col" className="h-12 px-4 text-sm font-medium whitespace-nowrap text-ink-muted">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const href = rowHref?.(row);
            return (
              // `relative` + the link's ::after make the whole row clickable while keeping one real link per row.
              <tr key={rowKey(row)} className={cn("h-12 border-b last:border-b-0", href && "relative hover:bg-canvas")}>
                {columns.map((c, i) => {
                  const suffix = c.suffix?.(row);
                  return (
                    <td key={c.header} className={cn("px-4 py-2 whitespace-nowrap", c.className)}>
                      {i === 0 && href ? (
                        <Link href={href} className="font-medium after:absolute after:inset-0 hover:underline">
                          {c.cell(row)}
                        </Link>
                      ) : (
                        c.cell(row)
                      )}
                      {suffix && <span className="ml-2">{suffix}</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
