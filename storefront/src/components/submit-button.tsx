"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

/**
 * A submit button that is disabled while its form is being sent and says what is happening ("Placing order…").
 * Inside an ActionForm pass `pending` from useActionState; a plain `<form action>` is tracked by useFormStatus.
 */
export function SubmitButton({
  pendingLabel,
  pending,
  className = "btn",
  children,
  disabled,
  ...props
}: ComponentProps<"button"> & { pendingLabel: string; pending?: boolean }) {
  const status = useFormStatus();
  const busy = pending ?? status.pending;
  return (
    <button type="submit" className={className} disabled={busy || disabled} {...props}>
      {busy ? pendingLabel : children}
    </button>
  );
}
