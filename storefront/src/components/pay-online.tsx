"use client";

import { useActionState } from "react";
import { payOrderAction } from "@/app/orders/[number]/actions";
import { ActionForm } from "./action-form";
import { Field } from "./field";
import { SubmitButton } from "./submit-button";

/**
 * The test card form for an Online order with a balance due. Standing in for a real gateway's form: no money moves, the
 * API checks the card's shape and declines a number ending 0002. A refused payment's sentence shows under the button.
 */
export function PayOnline({ number, token, amount }: { number: string; token?: string; amount: string }) {
  const [state, action, pending] = useActionState(payOrderAction, null);
  const errors = state?.errors ?? {};
  return (
    <div className="panel stack">
      <h2>Pay {amount} by card</h2>
      <p className="small muted">Test payment, no money moves. Pay with 4242 4242 4242 4242, or use a number ending 0002 to see a decline.</p>
      <ActionForm action={action} className="stack">
        <input type="hidden" name="number" value={number} />
        {token && <input type="hidden" name="token" value={token} />}
        <Field label="Card number" name="cardNumber" inputMode="numeric" autoComplete="cc-number" required error={errors.cardNumber} />
        <div className="row">
          <Field label="Expiry (MM/YY)" name="expiry" placeholder="MM/YY" autoComplete="cc-exp" required error={errors.expiry} />
          <Field label="Security code" name="cvc" inputMode="numeric" autoComplete="cc-csc" required error={errors.cvc} />
        </div>
        <Field label="Name on card" name="name" autoComplete="cc-name" required error={errors.name} />
        <p>
          <SubmitButton pending={pending} pendingLabel="Paying…">
            Pay {amount}
          </SubmitButton>
        </p>
      </ActionForm>
      {state?.error && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
    </div>
  );
}
