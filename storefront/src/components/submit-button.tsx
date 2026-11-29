"use client";

import { useContext, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Pending } from "./cart-form";

/**
 * A submit button that is disabled while its form is being sent and says what is happening ("Placing order…").
 * Inside an ActionForm pass `pending` from useActionState; inside a CartForm it follows that form; a plain
 * `<form action>` is tracked by useFormStatus. In a form with several submit buttons (a stepper and Remove), only
 * the pressed one, told apart by its `name` and `value`, shows its pending label; all of them are disabled.
 */
export function SubmitButton({
  pendingLabel,
  pending,
  className = "btn",
  children,
  disabled,
  ...props
}: ComponentProps<"button"> & { pendingLabel?: string; pending?: boolean }) {
  const status = useFormStatus();
  const form = useContext(Pending);
  const busy = pending ?? form?.pending ?? status.pending;
  const pressed = busy && (!form?.data || !props.name || form.data.get(props.name) === String(props.value));
  return (
    <button type="submit" className={className} disabled={busy || disabled} {...props}>
      {pressed && pendingLabel ? pendingLabel : children}
    </button>
  );
}
