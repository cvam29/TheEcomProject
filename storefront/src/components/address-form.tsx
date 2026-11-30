"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ActionForm } from "./action-form";
import { AddressFields, type AddressField } from "./address-fields";
import { Field } from "./field";
import { Notice } from "./notice";
import { SubmitButton } from "./submit-button";

export type AddressValues = Partial<Record<AddressField | "label", string>>;
/** What the save action answers when it doesn't redirect: everything typed, a message per field, or one sentence. */
export type AddressState = { values: AddressValues; errors?: Record<string, string>; error?: string } | null;

/** A saved address, new (`id` absent) or being edited; `next` is where to go after saving (the checkout, when it sent the customer here). */
export function AddressForm({
  action,
  states,
  values,
  id,
  next,
}: {
  action: (state: AddressState, data: FormData) => Promise<AddressState>;
  states: { code: string; name: string }[];
  values: AddressValues;
  id?: string;
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const v = state?.values ?? values;
  const errors = state?.errors ?? {};
  return (
    <ActionForm action={formAction} className="stack">
      {id && <input type="hidden" name="id" value={id} />}
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="Label (Home, Office)" name="label" maxLength={50} defaultValue={v.label ?? ""} error={errors.label} />
      <AddressFields values={v} errors={errors} states={states} />
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <div className="row">
        <SubmitButton pending={pending} pendingLabel="Saving…">
          Save address
        </SubmitButton>
        <Link className="btn ghost" href={next ?? "/account/addresses"}>
          Cancel
        </Link>
      </div>
    </ActionForm>
  );
}
