"use client";

import { useActionState, type ReactNode } from "react";
import Link from "next/link";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Notice } from "@/components/ui/notice";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  onDelete?: () => Promise<FormState>;
  type?: { name: string; productCount: number };
  /** Rendered between the name form and the delete card (the attributes list has its own forms, so it can't sit inside this one). */
  attributes?: ReactNode;
};

export function TypeForm({ action, onDelete, type, attributes }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [del, deleteAction, deleting] = useActionState(async () => onDelete!(), {});
  return (
    <div className="grid gap-6">
      <ActionForm action={formAction}>
        <FormPage
          wide={!!type}
          back={{ href: "/product-types", label: "Product types" }}
          title={type?.name ?? "New product type"}
          description={type ? `Used by ${type.productCount} ${type.productCount === 1 ? "product" : "products"}` : "Add attributes after creating the type"}
          actions={
            <>
              <Link href="/product-types" className={buttonVariants({ variant: "secondary" })}>
                Cancel
              </Link>
              <Button type="submit" variant="primary" pending={pending} pendingLabel={type ? "Saving…" : "Creating…"}>
                {type ? "Save changes" : "Create product type"}
              </Button>
            </>
          }
        >
          {state.error && !state.field && <Notice tone="danger">{state.error}</Notice>}
          <Card>
            <Field label="Name" name="name" defaultValue={type?.name} required maxLength={100} error={state.field === "name" ? state.error : undefined} />
          </Card>
        </FormPage>
      </ActionForm>
      {attributes}
      {onDelete && (
        <form action={deleteAction}>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-semibold">Delete product type</h2>
                <p className="text-[13px] text-ink-muted">Move its products to another type first.</p>
              </div>
              <Button type="submit" variant="danger" pending={deleting} pendingLabel="Deleting…">
                Delete product type
              </Button>
            </div>
            {del.error && <Notice tone="danger">{del.error}</Notice>}
          </Card>
        </form>
      )}
    </div>
  );
}
