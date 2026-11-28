"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Check, Field, FormError, type FormState } from "@/components/form";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  roleNames: string[];
  staff?: { fullName: string; roles: string[]; isBlocked: boolean };
};

/** Create (no `staff`) asks for email + password; edit adds the blocked toggle. */
export function StaffForm({ action, roleNames, staff }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <ActionForm action={formAction} className="max-w-lg space-y-4">
      {!staff && <Field label="Email" name="email" type="email" required />}
      <Field label="Full name" name="fullName" defaultValue={staff?.fullName} required maxLength={200} />
      {!staff && <Field label="Password" name="password" type="password" autoComplete="new-password" required />}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Roles</legend>
        <div className="flex flex-col gap-1">
          {roleNames.map((r) => (
            <Check key={r} label={r} name="roles" value={r} defaultChecked={staff?.roles.includes(r)} />
          ))}
        </div>
      </fieldset>
      {staff && <Check label="Blocked (can't log in)" name="isBlocked" defaultChecked={staff.isBlocked} />}
      <FormError error={state.error} />
      <Button type="submit" disabled={pending}>
        Save
      </Button>
    </ActionForm>
  );
}
