export type FormState = { error?: string };

import type { ComponentProps } from "react";

const input =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function Field({ label, ...props }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <input className={input} {...props} />
    </label>
  );
}

export function Check({ label, ...props }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4" {...props} />
      {label}
    </label>
  );
}

export function FormError({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}
