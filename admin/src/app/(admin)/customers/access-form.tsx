"use client";

import { useActionState } from "react";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Notice } from "@/components/ui/notice";

/** The customer's Blocked switch (customers.manage). */
export function AccessForm({ action, isBlocked }: { action: (s: FormState, f: FormData) => Promise<FormState>; isBlocked: boolean }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <ActionForm action={formAction}>
      <Card title="Access">
        {state.error && <Notice tone="danger">{state.error}</Notice>}
        <Checkbox label="Blocked" help="Blocked customers can't log in or place orders" name="isBlocked" defaultChecked={isBlocked} />
        <div>
          <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">
            Save changes
          </Button>
        </div>
      </Card>
    </ActionForm>
  );
}
