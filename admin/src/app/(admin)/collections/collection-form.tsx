"use client";

import { useActionState, type ReactNode } from "react";
import Link from "next/link";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, TextareaField } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Notice } from "@/components/ui/notice";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  /** Without products.manage the form is shown read-only, with no Save. */
  manage: boolean;
  collection?: { name: string; slug: string; description: string | null; imageUrl: string | null; isActive: boolean; productCount: number };
  /** More main-column cards (the product list). Their buttons belong to forms outside this one, via `form="…"`. */
  children?: ReactNode;
};

/** Name, slug, description, visibility and image of a collection. Its products are managed under it, on the edit page. */
export function CollectionForm({ action, manage, collection, children }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const fieldError = (name: string) => (state.field === name ? state.error : undefined);
  const count = collection?.productCount ?? 0;
  return (
    <ActionForm action={formAction}>
      <fieldset disabled={!manage} className="contents">
        <FormPage
          back={{ href: "/collections", label: "Collections" }}
          title={collection?.name ?? "New collection"}
          description={collection ? `${count} ${count === 1 ? "product" : "products"}` : "Add products after creating the collection"}
          actions={
            manage && (
              <>
                <Link href="/collections" className={buttonVariants({ variant: "secondary" })}>
                  Cancel
                </Link>
                <Button type="submit" variant="primary" pending={pending} pendingLabel={collection ? "Saving…" : "Creating…"}>
                  {collection ? "Save changes" : "Create collection"}
                </Button>
              </>
            )
          }
          side={
            <>
              <Card title="Visibility">
                <Checkbox label="Active" help="Inactive collections are hidden from the storefront" name="isActive" defaultChecked={collection?.isActive ?? true} />
              </Card>
              <Card title="Image">
                {collection?.imageUrl && (
                  <>
                    <input type="hidden" name="imageUrl" value={collection.imageUrl} />
                    {/* eslint-disable-next-line @next/next/no-img-element -- a blob URL of any size, shown as a preview */}
                    <img src={collection.imageUrl} alt="Collection image" className="aspect-video w-full rounded-lg border border-line object-cover" />
                    <Checkbox label="Remove image" name="removeImage" />
                  </>
                )}
                {manage && (
                  <div className="grid gap-1.5">
                    <label htmlFor="collection-image" className="text-[13px] font-medium">
                      {collection?.imageUrl ? "Replace image" : "Choose an image"}
                    </label>
                    <input
                      id="collection-image"
                      type="file"
                      name="image"
                      accept="image/jpeg,image/png,image/webp"
                      className="text-[13px] text-ink-muted file:mr-3 file:h-[30px] file:rounded-lg file:border file:border-line-strong file:bg-surface file:px-2.5 file:font-medium file:text-ink"
                    />
                    <p className="text-[13px] text-ink-muted">JPEG, PNG or WebP, up to 5 MB. Uploaded when you save.</p>
                  </div>
                )}
              </Card>
            </>
          }
        >
          {state.error && !state.field && <Notice tone="danger">{state.error}</Notice>}
          <Card title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" name="name" defaultValue={collection?.name} required maxLength={200} error={fieldError("name")} />
              <Field label="Slug" name="slug" defaultValue={collection?.slug} maxLength={200} help="Leave blank to use the name" error={fieldError("slug")} />
            </div>
            <TextareaField label="Description" name="description" defaultValue={collection?.description ?? ""} maxLength={2000} />
          </Card>
          {children}
        </FormPage>
      </fieldset>
    </ActionForm>
  );
}
