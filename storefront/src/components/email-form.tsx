"use client";

import { useActionState } from "react";
import { ActionForm } from "./action-form";
import { Field } from "./field";
import { Notice } from "./notice";
import { SubmitButton } from "./submit-button";

/** What an "email me a link" action answers when it doesn't redirect: the email back and why it wasn't sent. */
export type EmailState = { email: string; error: string } | null;

/** One email field and a button: "Email me a reset link", "Send a new link". Works without JavaScript (spec §7.5). */
export function EmailForm({ action, submit, pendingLabel }: { action: (state: EmailState, data: FormData) => Promise<EmailState>; submit: string; pendingLabel: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <ActionForm action={formAction} className="stack">
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state?.email ?? ""} />
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <SubmitButton className="btn block" pending={pending} pendingLabel={pendingLabel}>
        {submit}
      </SubmitButton>
    </ActionForm>
  );
}
