import type { ReactNode } from "react";
import type { MarkKind } from "@/content/store";

/** A food mark (green dot or brown triangle in a square), always with its word beside it. */
export function Mark({ kind, children }: { kind: MarkKind; children: ReactNode }) {
  return (
    <span>
      <i className={kind === "veg" ? "vm" : "vm non"} data-mark={kind} aria-hidden="true" />
      {children}
    </span>
  );
}
