"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { ActionForm } from "./action-form";
import { AddressFields } from "./address-fields";
import { Pending } from "./cart-form";
import { Field } from "./field";
import { Notice } from "./notice";
import { SubmitButton } from "./submit-button";

/** The checkout form's fields, as typed. */
export type CheckoutField =
  | "email"
  | "addressId"
  | "fullName"
  | "phone"
  | "line1"
  | "line2"
  | "city"
  | "pincode"
  | "stateCode"
  | "paymentMethod"
  | "buyerGstin";
export type CheckoutValues = Partial<Record<CheckoutField, string>>;

/**
 * What the checkout action answers when it doesn't redirect: everything typed (so the form comes back with it, with
 * or without JavaScript), a message per field from a 400, or one sentence for the whole form.
 */
export type CheckoutState = { values: CheckoutValues; errors?: Record<string, string>; error?: string } | null;

const TEST_CARD = { number: "4242 4242 4242 4242", expiry: "12/34", cvc: "123", name: "Test Card" };

/** A signed-in customer's saved address as the checkout shows it (`text` is the address on one line). */
export type SavedAddress = { id: string; label: string; isDefault: boolean; text: string };

/**
 * Spec §7.1 checkout: contact, delivery address, optional buyer GSTIN, payment method, and the summary (rendered on
 * the server, passed in) with Place order. One form, two buttons: Update re-prices the summary for the chosen state
 * (`intent=state`, no browser checks, so a half-filled form can re-price); Place order places it, and so does Enter
 * (a hidden copy of it comes first, so it is the form's default button).
 * A guest types an email and an address. A signed-in `customer` has their email filled in and picks a saved address
 * (the default first); with none saved, they type one as a guest does.
 */
export function CheckoutForm({
  action,
  states,
  methods,
  stateCode,
  summary,
  customer,
}: {
  action: (state: CheckoutState, data: FormData) => Promise<CheckoutState>;
  states: { code: string; name: string }[];
  methods: { value: string; name: string; help: string }[];
  stateCode: string | null;
  summary: ReactNode;
  customer?: { email: string; addresses: SavedAddress[] };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [data, setData] = useState<FormData | null>(null);
  const v = state?.values ?? {};
  const errors = state?.errors ?? {};
  const field = (name: keyof CheckoutValues) => ({ name, defaultValue: v[name] ?? "", error: errors[name] });
  const method = v.paymentMethod || methods[0]?.value;
  const saved = customer?.addresses ?? [];
  const update = (
    <SubmitButton className="btn ghost" name="intent" value="state" formNoValidate pendingLabel="Updating…">
      Update
    </SubmitButton>
  );

  return (
    <Pending.Provider value={{ pending, data }}>
      <ActionForm action={formAction} onData={setData} className="two">
        {/* The form's default button (the first submit button), so Enter or Go in a field places the order instead of
            pressing Update. Out of sight and out of the tab order; the visible Place order is below. */}
        <button type="submit" name="intent" value="place" className="default-submit" tabIndex={-1} aria-hidden="true" />
        <div className="stack">
          <div className="panel stack">
            <div className="spread">
              <h2>Contact</h2>
              <span className="mono muted" aria-hidden="true">
                01
              </span>
            </div>
            {customer ? (
              <>
                <p>{customer.email}</p>
                <input type="hidden" name="email" value={customer.email} />
              </>
            ) : (
              <Field
                label="Email"
                type="email"
                autoComplete="email"
                required
                help={
                  <>
                    We send the order link here. <Link href="/login?next=%2Fcheckout">Sign in</Link> to use a saved address
                  </>
                }
                {...field("email")}
              />
            )}
          </div>

          <div className="panel stack">
            <div className="spread">
              <h2>Delivery address</h2>
              <span className="mono muted" aria-hidden="true">
                02
              </span>
            </div>
            {saved.length > 0 ? (
              <>
                {saved.map((a) => (
                  <label key={a.id} className="pick">
                    <input type="radio" name="addressId" value={a.id} required defaultChecked={a.id === (v.addressId || saved[0].id)} />
                    <span>
                      <b>{a.label || "Address"}</b>
                      {a.isDefault && " (default)"}
                      <br />
                      <span className="small muted">{a.text}</span>
                    </span>
                  </label>
                ))}
                {errors.addressId && <p className="err">{errors.addressId}</p>}
                <div className="row">
                  {update}
                  <Link href="/account/addresses/new?next=%2Fcheckout">Add a new address</Link>
                </div>
              </>
            ) : (
              <AddressFields values={v} errors={errors} states={states} stateCode={stateCode} stateAction={update} />
            )}
            <details open={Boolean(v.buyerGstin || errors.buyerGstin)}>
              <summary>Buying for a business? Add a GSTIN</summary>
              <div className="stack tight" style={{ paddingTop: 12 }}>
                <Field label="GSTIN (15 characters)" maxLength={15} autoCapitalize="characters" help="It is printed on your tax invoice" {...field("buyerGstin")} />
              </div>
            </details>
          </div>

          <div className="panel stack" role="radiogroup" aria-labelledby="pay-h">
            <div className="spread">
              <h2 id="pay-h">Payment</h2>
              <span className="mono muted" aria-hidden="true">
                03
              </span>
            </div>
            {methods.map((m) => (
              <label key={m.value} className="pick">
                <input type="radio" name="paymentMethod" value={m.value} defaultChecked={m.value === method} />
                <span>
                  <b>{m.name}</b>
                  <br />
                  <span className="small muted">{m.help}</span>
                </span>
              </label>
            ))}
            {errors.paymentMethod && <p className="err">{errors.paymentMethod}</p>}
            {methods.some((m) => m.value === "Online") && (
              // Shown by globals.css only while Card is picked. Filled with the test card, which the API charges without moving money.
              <div className="card-fields stack tight">
                <Field label="Card number" name="cardNumber" inputMode="numeric" autoComplete="cc-number" defaultValue={TEST_CARD.number} error={errors.cardNumber} />
                <div className="row">
                  <Field label="Expiry (MM/YY)" name="cardExpiry" autoComplete="cc-exp" defaultValue={TEST_CARD.expiry} error={errors.cardExpiry} />
                  <Field label="Security code" name="cardCvc" inputMode="numeric" autoComplete="cc-csc" defaultValue={TEST_CARD.cvc} error={errors.cardCvc} />
                </div>
                <Field label="Name on card" name="cardName" autoComplete="cc-name" defaultValue={TEST_CARD.name} error={errors.cardName} />
                <p className="small muted">Test card: a number ending 0002 is declined</p>
              </div>
            )}
          </div>
        </div>

        <aside className="panel stack">
          <h2>Your order</h2>
          {summary}
          {state?.error && <Notice tone="danger">{state.error}</Notice>}
          <SubmitButton className="btn block" name="intent" value="place" pendingLabel="Placing order…">
            Place order
          </SubmitButton>
          <p className="small muted">You can cancel an unpaid order from its order page until we confirm it</p>
          <Link className="small" href="/cart">
            Edit cart
          </Link>
        </aside>
      </ActionForm>
    </Pending.Provider>
  );
}
