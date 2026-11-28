"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Field, FormError } from "@/components/form";
import { login } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <ActionForm action={action} className="space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <FormError error={state.error} />
      <Button type="submit" disabled={pending} className="w-full">
        Log in
      </Button>
    </ActionForm>
  );
}
