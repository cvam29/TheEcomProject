import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type Column<T> = {
  header: string; // sentence case: "Name", "Status"
  cell: (row: T) => ReactNode;
  /** Shown after the cell content, outside the link text (e.g. a Badge next to the name). */
  suffix?: (row: T) => ReactNode;
  className?: string; // per-column cell classes, e.g. "text-right tabular-nums"
};

type Props<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /**
   * If set, the whole row opens this page: the first column's content becomes the link and its ::after covers the row.
   * That overlay takes every click in the row; see DESIGN.md for row actions.
   */
  rowHref?: (row: T) => string;
  /** Shown instead of the table when there are no rows; usually an <EmptyState>. */
  empty?: ReactNode;
  /** Under the table, inside the card: the row count and pager. */
  footer?: ReactNode;
  /** No card of its own, for a table inside a <Card flush> that has a title. */
  bare?: boolean;
};

/** Server-rendered table in a card. The table scrolls inside the card when wider than the screen. */
export function DataTable<T>({ columns, rows, rowKey, rowHref, empty, footer, bare }: Props<T>) {
  if (rows.length === 0 && empty) return empty;
  return (
    <div className={cn(!bare && "overflow-hidden rounded-xl border border-line bg-surface shadow-lift")}>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.header}
                  scope="col"
                  className={cn("border-b border-line bg-tint px-5 py-2.5 text-xs font-medium whitespace-nowrap text-ink-muted", c.className)}
                >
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
                <tr
                  key={rowKey(row)}
                  className={cn(
                    "border-b border-line last:border-b-0",
                    href && "relative transition-colors hover:bg-row-hover motion-reduce:transition-none",
                  )}
                >
                  {columns.map((c, i) => {
                    const suffix = c.suffix?.(row);
                    return (
                      <td key={c.header} className={cn("h-[52px] px-5 whitespace-nowrap", c.className)}>
                        {i === 0 && href ? (
                          <Link href={href} className="inline-flex items-center gap-3 rounded-sm font-medium after:absolute after:inset-0">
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
      {footer && (
        <div className="flex min-h-[50px] flex-wrap items-center justify-between gap-3 border-t border-line py-2.5 pr-3 pl-5 text-[13px] text-ink-muted">
          {footer}
        </div>
      )}
    </div>
  );
}
