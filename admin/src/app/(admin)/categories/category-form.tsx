"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ActionForm, type FormState } from "@/components/action-form";
import { DeleteCard } from "@/components/delete-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, SelectField, TextareaField } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Notice } from "@/components/ui/notice";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  onDelete?: (s: FormState) => Promise<FormState>;
  parents: { id: string; label: string }[];
  category?: { name: string; slug: string; parentId: string | null; description: string | null; imageUrl: string | null; isActive: boolean };
};

export function CategoryForm({ action, onDelete, parents, category }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const fieldError = (name: string) => (state.field === name ? state.error : undefined);
  return (
    <div className="grid max-w-[640px] gap-6">
      <ActionForm action={formAction}>
        <FormPage
          back={{ href: "/categories", label: "Categories" }}
          title={category?.name ?? "New category"}
          actions={
            <>
              <Link href="/categories" className={buttonVariants({ variant: "secondary" })}>
                Cancel
              </Link>
              <Button type="submit" variant="primary" pending={pending} pendingLabel={category ? "Saving…" : "Creating…"}>
                {category ? "Save changes" : "Create category"}
              </Button>
            </>
          }
        >
          {state.error && !state.field && <Notice tone="danger">{state.error}</Notice>}
          {category?.imageUrl && <input type="hidden" name="imageUrl" value={category.imageUrl} />}
          <Card title="Details">
            <Field label="Name" name="name" defaultValue={category?.name} required maxLength={200} error={fieldError("name")} />
            <Field
              label="Slug"
              name="slug"
              defaultValue={category?.slug}
              maxLength={200}
              help="The last part of the category's web address. Leave blank to use the name."
              error={fieldError("slug")}
            />
            <SelectField label="Parent category" name="parentId" defaultValue={category?.parentId ?? ""}>
              <option value="">None</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </SelectField>
            <TextareaField label="Description" name="description" defaultValue={category?.description ?? ""} maxLength={2000} />
          </Card>
          <Card title="Visibility">
            <Checkbox label="Active" help="Inactive categories are hidden from the storefront" name="isActive" defaultChecked={category?.isActive ?? true} />
          </Card>
        </FormPage>
      </ActionForm>
      {onDelete && <DeleteCard action={onDelete} label="Delete category" help="Move its sub-categories elsewhere first." />}
    </div>
  );
}
