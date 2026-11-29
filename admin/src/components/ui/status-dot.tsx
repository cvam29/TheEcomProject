import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  success: "before:bg-success", // text stays ink: the usual, healthy state
  danger: "text-danger before:bg-danger",
  warn: "text-warn before:bg-warn",
  idle: "text-ink-muted before:bg-line-strong",
};

/** Status as a coloured dot plus text, never colour alone: <StatusDot tone="danger">Blocked</StatusDot>. */
export function StatusDot({ tone = "success", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[13px] whitespace-nowrap before:size-1.5 before:shrink-0 before:rounded-full", tones[tone])}>
      {children}
    </span>
  );
}
