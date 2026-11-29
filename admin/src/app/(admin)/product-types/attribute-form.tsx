"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, SelectField, TextareaField } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Notice } from "@/components/ui/notice";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  onDelete?: () => Promise<FormState>;
  type: { id: string; name: string };
  attribute?: { key: string; label: string; kind: string; options: string[]; isFilterable: boolean; isPublic: boolean };
};

export function AttributeForm({ action, onDelete, type, attribute }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [del, deleteAction, deleting] = useActionState(async () => onDelete!(), {});
  const fieldError = (name: string) => (state.field === name ? state.error : undefined);
  const back = `/product-types/${type.id}`;
  return (
    <div className="grid max-w-[640px] gap-6">
      <ActionForm action={formAction}>
        <FormPage
          back={{ href: back, label: type.name }}
          title={attribute?.label ?? "New attribute"}
          actions={
            <>
              <Link href={back} className={buttonVariants({ variant: "secondary" })}>
                Cancel
              </Link>
              <Button type="submit" variant="primary" pending={pending} pendingLabel={attribute ? "Saving…" : "Creating…"}>
                {attribute ? "Save changes" : "Create attribute"}
              </Button>
            </>
          }
        >
          {state.error && !state.field && <Notice tone="danger">{state.error}</Notice>}
          <Card title="Details">
            <Field label="Label" name="label" defaultValue={attribute?.label} required maxLength={200} />
            <Field
              label="Key"
              name="key"
              defaultValue={attribute?.key}
              required
              readOnly={!!attribute}
              pattern="[a-z][a-z0-9_]*"
              help="Used by the storefront: lowercase letters, digits and underscores. Can't change after creating."
              error={fieldError("key")}
            />
            {/* The Options box shows only while Select is chosen, by CSS alone, so it also works without JavaScript. */}
            <div className="group grid gap-4">
              <SelectField label="Kind" name="kind" defaultValue={attribute?.kind ?? "Text"}>
                <option value="Text">Text</option>
                <option value="Number">Number</option>
                <option value="Select">Select</option>
                <option value="Bool">Yes or no</option>
              </SelectField>
              <div className="hidden group-has-[option[value=Select]:checked]:block">
                <TextareaField label="Options" name="options" defaultValue={attribute?.options.join("\n")} help="One per line. Only for the Select kind." />
              </div>
            </div>
          </Card>
          <Card title="Storefront">
            <Checkbox label="Shoppers can filter by this" name="isFilterable" defaultChecked={attribute?.isFilterable ?? false} />
            <Checkbox
              label="Show on the product page"
              help="Untick for staff-only fields like supplier codes"
              name="isPublic"
              defaultChecked={attribute?.isPublic ?? true}
            />
          </Card>
        </FormPage>
      </ActionForm>
      {onDelete && (
        <form action={deleteAction}>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-semibold">Delete attribute</h2>
                <p className="text-[13px] text-ink-muted">Products of this type lose the value they hold for it.</p>
              </div>
              <Button type="submit" variant="danger" pending={deleting} pendingLabel="Deleting…">
                Delete attribute
              </Button>
            </div>
            {del.error && <Notice tone="danger">{del.error}</Notice>}
          </Card>
        </form>
      )}
    </div>
  );
}
