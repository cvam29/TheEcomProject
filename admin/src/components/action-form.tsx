"use client";

import { startTransition, type ComponentProps } from "react";

/** A form that submits to a useActionState action without React's automatic reset, so input survives an error. */
export function ActionForm({ action, ...props }: { action: (f: FormData) => void } & Omit<ComponentProps<"form">, "action">) {
  return (
    <form
      {...props}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    />
  );
}
