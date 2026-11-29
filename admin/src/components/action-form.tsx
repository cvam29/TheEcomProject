"use client";

import { startTransition, type ComponentProps } from "react";

/** What a useActionState action returns: an error message to show, or nothing (it redirected). */
export type FormState = { error?: string; /** The request field a "duplicate" error is about, e.g. "slug". */ field?: string };

/**
 * A form bound to a useActionState action.
 * Before hydration the browser submits it natively: React renders it as a POST to the server action
 * (method, enctype and action fields), so fields never end up in a GET URL.
 * Once hydrated, onSubmit runs the action in a transition instead. Because the event is defaultPrevented,
 * React skips its own action handling (and its automatic form reset), so input survives an error.
 * The submit button that was pressed goes into the data too (its `name=value`, e.g. `intent=add-variant`), as it
 * would in a native submit. `onData` sees the data first (e.g. to tell which button is pending).
 */
export function ActionForm({
  action,
  onData,
  ...props
}: { action: (f: FormData) => void; onData?: (f: FormData) => void } & Omit<ComponentProps<"form">, "action">) {
  return (
    <form
      {...props}
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => {
          onData?.(data);
          action(data);
        });
      }}
    />
  );
}
