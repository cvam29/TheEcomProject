import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Text-like input. Usually wrapped by <Field>, which adds the label, help and error. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg border border-input bg-surface px-3 text-base text-ink focus-visible:border-ink aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-muted",
        className,
      )}
      {...props}
    />
  );
}
