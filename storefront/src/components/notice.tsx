import type { ReactNode } from "react";

/** A ruled note on the page: a fact (neutral), something to look at (warn), or a form error (danger, role=alert). */
export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "danger"; children: ReactNode }) {
  return (
    <div className={`notice stack tight ${tone}`} role={tone === "danger" ? "alert" : undefined}>
      {children}
    </div>
  );
}
