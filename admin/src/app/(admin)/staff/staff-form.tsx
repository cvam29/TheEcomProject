"use client";

import { useActionState, type ReactNode } from "react";
import Link from "next/link";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Notice } from "@/components/ui/notice";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  roles: { name: string; summary: string }[];
  staff?: { fullName: string; email: string; roles: string[]; isBlocked: boolean };
  /** The detail page's tab bar. */
  tabs?: ReactNode;
};

/** Create (no `staff`) asks for email + password; edit shows the email as the description and adds Access. */
export function StaffForm({ action, roles, staff, tabs }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <ActionForm action={formAction}>
      <FormPage
        back={{ href: "/staff", label: "Staff" }}
        title={staff ? staff.fullName || staff.email : "New staff member"}
        description={staff?.email}
        tabs={tabs}
        actions={
          <>
            <Link href="/staff" className={buttonVariants({ variant: "secondary" })}>
              Cancel
            </Link>
            <Button type="submit" variant="primary" pending={pending} pendingLabel={staff ? "Saving…" : "Creating…"}>
              {staff ? "Save changes" : "Create staff member"}
            </Button>
          </>
        }
      >
        {state.error && <Notice tone="danger">{state.error}</Notice>}
        <Card title="Details">
          <Field label="Full name" name="fullName" defaultValue={staff?.fullName} required maxLength={200} />
          {!staff && <Field label="Email" name="email" type="email" autoComplete="off" required />}
          {!staff && <Field label="Password" name="password" type="password" autoComplete="new-password" required />}
        </Card>
        <Card title="Roles">
          {roles.map((r) => (
            <Checkbox
              key={r.name}
              label={r.name}
              help={r.summary}
              name="roles"
              value={r.name}
              defaultChecked={staff?.roles.includes(r.name)}
            />
          ))}
        </Card>
        {staff && (
          <Card title="Access">
            <Checkbox label="Blocked" help="Blocked staff can't log in." name="isBlocked" defaultChecked={staff.isBlocked} />
          </Card>
        )}
      </FormPage>
    </ActionForm>
  );
}
