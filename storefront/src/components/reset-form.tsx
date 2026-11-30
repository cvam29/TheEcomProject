"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ActionForm } from "./action-form";
import { Field } from "./field";
import { Notice } from "./notice";
import { SubmitButton } from "./submit-button";

/** What the reset action answers when it doesn't redirect: the link is dead, the password breaks a rule, or a sentence. */
export type ResetState = { expired?: true; password?: string; error?: string } | null;

/** The new password for a reset link; the email and code from the link ride along hidden. Works without JavaScript. */
export function ResetForm({ action, email, code }: { action: (state: ResetState, data: FormData) => Promise<ResetState>; email: string; code: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <ActionForm action={formAction} className="stack">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="code" value={code} />
      {/* Remounted (so emptied) once the form is sent: a refused password never comes back. */}
      <Field
        key={String(pending)}
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        help="At least 6 characters, with a capital letter, a number and a symbol"
        error={state?.password}
      />
      {state?.expired && (
        <Notice tone="danger">
          <p>This link has expired or was already used</p>
          <p>
            <Link href="/account/forgot">Get a new link</Link>
          </p>
        </Notice>
      )}
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <SubmitButton className="btn block" pending={pending} pendingLabel="Saving…">
        Save password
      </SubmitButton>
    </ActionForm>
  );
}
