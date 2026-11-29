"use client";

import { startTransition, useRef, type ComponentProps } from "react";

/** What a useActionState action returns: an error message to show, or nothing (it redirected). */
export type FormState = { error?: string; /** The request field a "duplicate" error is about, e.g. "slug". */ field?: string };

type Submitter = HTMLButtonElement | HTMLInputElement;

/**
 * A form bound to a useActionState action.
 * Before hydration the browser submits it natively: React renders it as a POST to the server action
 * (method, enctype and action fields), so fields never end up in a GET URL.
 * Once hydrated, onSubmit runs the action in a transition instead. Because the event is defaultPrevented,
 * React skips its own action handling (and its automatic form reset), so input survives an error.
 * The submit button that was pressed goes into the data too (its `name=value`, e.g. `intent=add-variant`), as it
 * would in a native submit. Some engines (the Obscura headless browser) have no `SubmitEvent.submitter`, so the last
 * clicked submit button stands in; to submit with a button from code, `.click()` it rather than `requestSubmit(button)`.
 * A value that must always arrive belongs in a hidden input, not on the button.
 * `onData` sees the data first (e.g. to tell which button is pending).
 */
export function ActionForm({
  action,
  onData,
  ...props
}: { action: (f: FormData) => void; onData?: (f: FormData) => void } & Omit<ComponentProps<"form">, "action">) {
  const clicked = useRef<Submitter | null>(null);
  return (
    <form
      {...props}
      action={action}
      onClickCapture={(e) => {
        const b = (e.target as Element).closest?.("button, input[type=submit]") as Submitter | null;
        clicked.current = b?.type === "submit" ? b : null;
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const native = e.nativeEvent as SubmitEvent;
        const submitter = ("submitter" in native ? native.submitter : clicked.current) as Submitter | null;
        clicked.current = null;
        const data = new FormData(e.currentTarget);
        if (submitter?.name) data.append(submitter.name, submitter.value);
        startTransition(() => {
          onData?.(data);
          action(data);
        });
      }}
    />
  );
}
