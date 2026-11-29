import type { ReactNode } from "react";

/** Label and value pairs in a side card (a customer's email, phone, joined date). Rows with no value are left out. */
export function Facts({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-4 gap-y-3">
      {rows
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Right-aligned money sums under a table (subtotal, discount, total). `strong` marks the last, bold line. */
export function Sums({ rows }: { rows: [label: ReactNode, value: ReactNode, strong?: boolean][] }) {
  return (
    <dl className="grid justify-end gap-y-2 border-t border-line px-5 py-4 tabular-nums">
      {rows.map(([label, value, strong], i) => (
        <div key={i} className={`grid grid-cols-[minmax(0,1fr)_120px] gap-x-6 text-right ${strong ? "font-semibold" : ""}`}>
          <dt className={strong ? "" : "text-ink-muted"}>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
