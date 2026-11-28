"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FormSection } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  roles: { name: string; permissions: number }[];
  staff?: { fullName: string; roles: string[]; isBlocked: boolean };
};

const count = (n: number) => (n === 0 ? "No permissions" : n === 1 ? "1 permission" : `${n} permissions`);

/** Create (no `staff`) asks for email + password; edit adds the Access section. */
export function StaffForm({ action, roles, staff }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <ActionForm action={formAction} className="max-w-[560px] space-y-8">
      <FormSection title="Details">
        {!staff && <Field label="Email" name="email" type="email" autoComplete="off" required />}
        <Field label="Full name" name="fullName" defaultValue={staff?.fullName} required maxLength={200} />
        {!staff && <Field label="Password" name="password" type="password" autoComplete="new-password" required />}
      </FormSection>
      <FormSection title="Roles">
        {roles.map((r) => (
          <Checkbox
            key={r.name}
            label={r.name}
            help={count(r.permissions)}
            name="roles"
            value={r.name}
            defaultChecked={staff?.roles.includes(r.name)}
          />
        ))}
      </FormSection>
      {staff && (
        <FormSection title="Access">
          <Checkbox label="Blocked" help="Blocked staff can't log in." name="isBlocked" defaultChecked={staff.isBlocked} />
        </FormSection>
      )}
      {state.error && <Notice tone="danger">{state.error}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" pending={pending} pendingLabel={staff ? "Saving…" : "Creating…"}>
          {staff ? "Save changes" : "Create staff member"}
        </Button>
        <Link href="/staff" className={buttonVariants({ variant: "secondary" })}>
          Cancel
        </Link>
      </div>
    </ActionForm>
  );
}
