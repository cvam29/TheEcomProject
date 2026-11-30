"use client";

import { useActionState } from "react";
import { ActionForm } from "./action-form";
import { Field } from "./field";
import { Notice } from "./notice";
import { SubmitButton } from "./submit-button";

/** What a sign-in or register action answers when it doesn't redirect: the email back (never the password), a message per field, or one sentence. */
export type AuthState = { email: string; errors?: { email?: string; password?: string }; error?: string } | null;

/**
 * Email and password, for Sign in and Create account. Posts to a Server Action, so it works without JavaScript; a
 * refused attempt comes back with the email kept and the password empty (spec §7.5). `next` rides along hidden.
 */
export function AuthForm({
  action,
  next,
  submit,
  pendingLabel,
  newPassword = false,
}: {
  action: (state: AuthState, data: FormData) => Promise<AuthState>;
  next: string | null;
  submit: string;
  pendingLabel: string;
  newPassword?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <ActionForm action={formAction} className="stack">
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state?.email ?? ""} error={state?.errors?.email} />
      {/* Remounted (so emptied) once the form is sent: a refused attempt never comes back with the password, with JavaScript too. */}
      <Field
        key={String(pending)}
        label="Password"
        name="password"
        type="password"
        autoComplete={newPassword ? "new-password" : "current-password"}
        required
        help={newPassword ? "At least 6 characters, with a capital letter, a number and a symbol" : undefined}
        error={state?.errors?.password}
      />
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <SubmitButton className="btn block" pending={pending} pendingLabel={pendingLabel}>
        {submit}
      </SubmitButton>
    </ActionForm>
  );
}
