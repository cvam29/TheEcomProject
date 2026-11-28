import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "border-border bg-canvas text-ink-muted",
  success: "border-success/25 bg-success-tint text-success",
  danger: "border-danger/25 bg-danger-tint text-danger",
};

/** A short status word in a table cell or next to a title: "Active", "Blocked", "Locked". */
export function Badge({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-sm font-medium", tones[tone])}>
      {children}
    </span>
  );
}
