"use client";

import { useActionState } from "react";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";

/**
 * The danger zone under an edit form: one button that deletes, and the API's reason if it refuses (409 `in_use`).
 * `action` must be a bound Server Action (e.g. `deleteCategory.bind(null, id)`), not a client closure: passed straight to
 * useActionState it renders as a real POST, so deleting also works without JavaScript.
 */
export function DeleteCard({ action, label, help }: { action: (s: FormState) => Promise<FormState>; label: string; help: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <ActionForm action={formAction}>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-semibold">{label}</h2>
            <p className="text-[13px] text-ink-muted">{help}</p>
          </div>
          <Button type="submit" variant="danger" pending={pending} pendingLabel="Deleting…">
            {label}
          </Button>
        </div>
        {state.error && <Notice tone="danger">{state.error}</Notice>}
      </Card>
    </ActionForm>
  );
}
