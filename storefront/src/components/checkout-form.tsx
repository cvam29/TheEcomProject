"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { ActionForm } from "./action-form";
import { Pending } from "./cart-form";
import { Field } from "./field";
import { Notice } from "./notice";
import { SubmitButton } from "./submit-button";

/** The checkout form's fields, as typed. */
export type CheckoutField = "email" | "fullName" | "phone" | "line1" | "line2" | "city" | "pincode" | "stateCode" | "paymentMethod" | "buyerGstin";
export type CheckoutValues = Partial<Record<CheckoutField, string>>;

/**
 * What the checkout action answers when it doesn't redirect: everything typed (so the form comes back with it, with
 * or without JavaScript), a message per field from a 400, or one sentence for the whole form.
 */
export type CheckoutState = { values: CheckoutValues; errors?: Record<string, string>; error?: string } | null;

/**
 * Spec §7.1 checkout for a guest: contact, delivery address, optional buyer GSTIN, payment method, and the summary
 * (rendered on the server, passed in) with Place order. One form, two buttons: Update re-prices the summary for the
 * chosen state (`intent=state`, no browser checks, so a half-filled form can re-price); Place order places it, and so
 * does Enter (a hidden copy of it comes first, so it is the form's default button).
 */
export function CheckoutForm({
  action,
  states,
  methods,
  stateCode,
  summary,
}: {
  action: (state: CheckoutState, data: FormData) => Promise<CheckoutState>;
  states: { code: string; name: string }[];
  methods: { value: string; name: string; help: string }[];
  stateCode: string | null;
  summary: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [data, setData] = useState<FormData | null>(null);
  const v = state?.values ?? {};
  const errors = state?.errors ?? {};
  const field = (name: keyof CheckoutValues) => ({ name, defaultValue: v[name] ?? "", error: errors[name] });
  const method = v.paymentMethod || methods[0]?.value;

  return (
    <Pending.Provider value={{ pending, data }}>
      <ActionForm action={formAction} onData={setData} className="two">
        {/* The form's default button (the first submit button), so Enter or Go in a field places the order instead of
            pressing Update. Out of sight and out of the tab order; the visible Place order is below. */}
        <button type="submit" name="intent" value="place" className="default-submit" tabIndex={-1} aria-hidden="true" />
        <div className="stack">
          <div className="panel stack">
            <h2>Contact</h2>
            <Field label="Email" type="email" autoComplete="email" required help="We send the order link here" {...field("email")} />
          </div>

          <div className="panel stack">
            <h2>Delivery address</h2>
            <Field label="Full name" autoComplete="name" required {...field("fullName")} />
            <Field label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" required {...field("phone")} />
            <Field label="Flat, house, street" autoComplete="address-line1" required {...field("line1")} />
            <Field label="Area, landmark (optional)" autoComplete="address-line2" {...field("line2")} />
            <div className="cols2">
              <Field label="City" autoComplete="address-level2" required {...field("city")} />
              <Field label="PIN code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="postal-code" required {...field("pincode")} />
            </div>
            <div className="field">
              <label htmlFor="f-stateCode">State</label>
              <div className="row nowrap">
                <select
                  className="input"
                  id="f-stateCode"
                  name="stateCode"
                  required
                  defaultValue={v.stateCode ?? stateCode ?? ""}
                  aria-invalid={errors.stateCode ? true : undefined}
                  aria-describedby={errors.stateCode ? "f-stateCode-error" : undefined}
                >
                  <option value="">Choose a state</option>
                  {states.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <SubmitButton className="btn ghost" name="intent" value="state" formNoValidate pendingLabel="Updating…">
                  Update
                </SubmitButton>
              </div>
              {errors.stateCode && (
                <p className="err" id="f-stateCode-error">
                  {errors.stateCode}
                </p>
              )}
            </div>
            <details open={Boolean(v.buyerGstin || errors.buyerGstin)}>
              <summary>Buying for a business? Add a GSTIN</summary>
              <div className="stack tight" style={{ paddingTop: 12 }}>
                <Field label="GSTIN (15 characters)" maxLength={15} autoCapitalize="characters" help="It is printed on your tax invoice" {...field("buyerGstin")} />
              </div>
            </details>
          </div>

          <div className="panel stack" role="radiogroup" aria-labelledby="pay-h">
            <h2 id="pay-h">Payment</h2>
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
