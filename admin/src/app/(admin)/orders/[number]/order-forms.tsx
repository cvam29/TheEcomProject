"use client";

import { useActionState, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, SelectField, TextareaField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { money } from "@/lib/utils";
import { METHODS } from "../labels";
import type { OrderState } from "./actions";

type Action = (s: OrderState, f: FormData) => Promise<OrderState>;

/**
 * A form bound to one order action. After an error the posted values come back in the state, so a no-JavaScript
 * post shows what was typed; with JavaScript the inputs keep it anyway. An error about a field shows on that field,
 * anything else (a 409, a permission problem) as a notice at the top.
 */
function useOrderForm(action: Action, fields: string[]) {
  const [state, formAction, pending] = useActionState(action, {});
  const value = (k: string, fallback: string | number | null = "") => state.values?.[k] ?? String(fallback ?? "");
  const error = (k: string) => (state.field === k ? state.error : undefined);
  const notice = state.error && !(state.field && fields.includes(state.field)) ? <Notice tone="danger">{state.error}</Notice> : null;
  return { formAction, pending, value, error, notice };
}

const REFUND_METHODS = METHODS.filter((m) => m.value !== "COD");
const options = (list: typeof METHODS) =>
  list.map((m) => (
    <option key={m.value} value={m.value}>
      {m.label}
    </option>
  ));

/**
 * One button per status the API allows next ("Mark as shipped"); the first is the screen's primary action. Each button
 * is its own form carrying the status in a hidden input: some engines leave the pressed button's name=value out of
 * the posted data, and an empty status would be a 400.
 */
export function StatusForm({ action, next }: { action: Action; next: string[] }) {
  const { formAction, pending, notice } = useOrderForm(action, []);
  const [pressed, setPressed] = useState("");
  if (next.length === 0) return null;
  return (
    <div className="grid gap-2">
      {notice}
      {next.map((s, i) => (
        <ActionForm key={s} action={formAction} onData={() => setPressed(s)} className="grid">
          <input type="hidden" name="status" value={s} />
          <Button type="submit" variant={i === 0 ? "primary" : "secondary"} pending={pending && pressed === s} pendingLabel="Saving…">
            Mark as {s.toLowerCase()}
          </Button>
        </ActionForm>
      ))}
    </div>
  );
}

/** Confirms a cancellation. When the order holds money, the refund of all of it is part of the same step. */
export function CancelForm({ action, number, held }: { action: Action; number: string; held: number }) {
  const { formAction, pending, value, error, notice } = useOrderForm(action, ["method", "reference"]);
  return (
    <ActionForm action={formAction}>
      <Card title="Cancel order">
        {notice}
        <p className="text-[13px] text-ink-muted">Cancelling puts the items back in stock. It can&apos;t be undone.</p>
        {held > 0 && (
          <>
            <input type="hidden" name="withRefund" value="1" />
            <input type="hidden" name="expectedHeld" value={String(held)} />
            <p>This order holds {money(held)}. Cancelling refunds all of it.</p>
            <Field label="Refund amount" defaultValue={String(held)} readOnly help="All of what the order holds" />
            <SelectField label="Refund by" name="method" defaultValue={value("method", "BankTransfer")} error={error("method")}>
              {options(REFUND_METHODS)}
            </SelectField>
            <Field label="Reference" name="reference" defaultValue={value("reference")} maxLength={200} help="The UPI reference (UTR) or bank reference" error={error("reference")} />
          </>
        )}
        <div className="grid gap-2">
          <Button type="submit" variant="danger" pending={pending} pendingLabel="Cancelling…">
            {held > 0 ? `Cancel and refund ${money(held)}` : "Cancel order"}
          </Button>
          <Link href={`/orders/${number}`} className={buttonVariants()}>
            Keep order
          </Link>
        </div>
      </Card>
    </ActionForm>
  );
}

export function PaymentForm({ action, method, due }: { action: Action; method: string; due: number }) {
  const { formAction, pending, value, error, notice } = useOrderForm(action, ["method", "amount", "result", "reference"]);
  return (
    <ActionForm action={formAction}>
      <Card title="Record payment">
        {notice}
        <SelectField label="Payment method" name="method" defaultValue={value("method", METHODS.some((m) => m.value === method) ? method : "UPI")} error={error("method")}>
          {options(METHODS)}
        </SelectField>
        <Field
          label="Amount"
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          required
          defaultValue={value("amount", due)}
          help={`Balance due ${money(due)}`}
          error={error("amount")}
        />
        <SelectField label="Result" name="result" defaultValue={value("result", "Successful")} help="Failed payments are kept in the list but don't count as paid" error={error("result")}>
          <option value="Successful">Successful</option>
          <option value="Failed">Failed</option>
        </SelectField>
        <Field label="Reference" name="reference" defaultValue={value("reference")} maxLength={200} help="The UPI reference (UTR), a bank reference or a receipt number" error={error("reference")} />
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Recording…">
          Record payment
        </Button>
      </Card>
    </ActionForm>
  );
}

export function RefundForm({ action, held }: { action: Action; held: number }) {
  const { formAction, pending, value, error, notice } = useOrderForm(action, ["method", "amount", "reference"]);
  return (
    <ActionForm action={formAction}>
      <Card title="Refund">
        {notice}
        <Field
          label="Refund amount"
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          required
          defaultValue={value("amount")}
          help={`Up to ${money(held)}, what the order holds`}
          error={error("amount")}
        />
        <SelectField label="Refund by" name="method" defaultValue={value("method", "BankTransfer")} error={error("method")}>
          {options(REFUND_METHODS)}
        </SelectField>
        <Field label="Reference" name="reference" defaultValue={value("reference")} maxLength={200} error={error("reference")} />
        <Button type="submit" pending={pending} pendingLabel="Recording…">
          Record refund
        </Button>
      </Card>
    </ActionForm>
  );
}

type Address = { fullName: string; phone: string; line1: string; line2: string | null; city: string; stateCode: string; pincode: string };

/** The order's delivery address; editable until the order ships. The state decides the GST split. */
export function AddressForm({
  action,
  address,
  states,
  editable,
}: {
  action: Action;
  address: Address;
  states: { code: string; name: string }[];
  editable: boolean;
}) {
  const fields = ["fullName", "phone", "line1", "line2", "city", "stateCode", "pincode"];
  const { formAction, pending, value, error, notice } = useOrderForm(action, fields);
  const f = (k: keyof Address) => ({ name: k, defaultValue: value(k, address[k]), error: error(k) });
  const list = states.some((s) => s.code === address.stateCode) ? states : [{ code: address.stateCode, name: address.stateCode }, ...states];
  return (
    <ActionForm action={formAction}>
      <Card title="Delivery address" actions={<p className="text-[13px] text-ink-muted">{editable ? "Can be changed until the order ships" : "Can't be changed once the order ships"}</p>}>
        {notice}
        <fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" {...f("fullName")} required maxLength={200} autoComplete="off" />
          <Field label="Phone" {...f("phone")} required inputMode="tel" maxLength={20} autoComplete="off" />
          <div className="sm:col-span-2">
            <Field label="Address line 1" {...f("line1")} required maxLength={200} autoComplete="off" />
          </div>
          <div className="sm:col-span-2">
            <Field label="Address line 2" {...f("line2")} maxLength={200} autoComplete="off" />
          </div>
          <Field label="City" {...f("city")} required maxLength={100} autoComplete="off" />
          <Field label="PIN code" {...f("pincode")} required inputMode="numeric" maxLength={6} autoComplete="off" />
          <SelectField label="State" name="stateCode" defaultValue={value("stateCode", address.stateCode)} error={error("stateCode")} help="Decides whether the order carries CGST and SGST or IGST">
            {list.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </SelectField>
        </fieldset>
        {editable && (
          <div>
            <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">
              Save address
            </Button>
          </div>
        )}
      </Card>
    </ActionForm>
  );
}

type Saved = Address & { id: string; label: string; isDefault: boolean };

/** The customer's saved addresses: picking one and pressing the button replaces the delivery address. */
export function SavedAddressForm({ action, addresses, inUse, editable, customerLink }: { action: Action; addresses: Saved[]; inUse?: string; editable: boolean; customerLink: ReactNode }) {
  const { formAction, pending, notice } = useOrderForm(action, []);
  return (
    <ActionForm action={formAction}>
      <Card title="Saved addresses" actions={customerLink}>
        {notice}
        <fieldset disabled={!editable} className="grid gap-3">
          <legend className="sr-only">Saved addresses</legend>
          {addresses.map((a) => (
            <label key={a.id} className="flex gap-2.5">
              <span className="flex h-5 items-center">
                <input type="radio" name="addressId" value={a.id} required defaultChecked={a.id === inUse} className="size-4 accent-panel" />
              </span>
              <span>
                <span className="font-medium">{a.label}</span> {a.id === inUse && <Badge>In use</Badge>}
                <span className="block text-[13px] text-ink-muted">{[a.line1, a.line2, `${a.city} ${a.pincode}`].filter(Boolean).join(", ")}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {editable && (
          <div>
            <Button type="submit" pending={pending} pendingLabel="Saving…">
              Use this address
            </Button>
          </div>
        )}
      </Card>
    </ActionForm>
  );
}

/** The note box above the timeline. Notes can't be edited or deleted afterwards. */
export function NoteForm({ action }: { action: Action }) {
  const { formAction, pending, value, error, notice } = useOrderForm(action, ["text"]);
  return (
    <ActionForm action={formAction} className="grid gap-2">
      {notice}
      <TextareaField label="Note" name="text" required maxLength={2000} rows={2} defaultValue={value("text")} help="Only staff see notes. They can't be edited later." error={error("text")} className="min-h-16" />
      <div>
        <Button type="submit" size="sm" pending={pending} pendingLabel="Adding…">
          Add note
        </Button>
      </div>
    </ActionForm>
  );
}

const never = () => () => {};

/** Copies the UPI link. Only rendered once JavaScript runs: without it the link is there to select by hand. */
export function CopyButton({ text }: { text: string }) {
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  const [copied, setCopied] = useState(false);
  if (!hydrated) return null;
  return (
    <Button
      type="button"
      size="sm"
      onClick={async () => {
        await navigator.clipboard?.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Link copied" : "Copy link"}
    </Button>
  );
}
