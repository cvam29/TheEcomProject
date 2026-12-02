"use client";

import { useActionState, useState } from "react";
import { reviewAction } from "@/app/orders/[number]/actions";
import { ActionForm } from "./action-form";
import { Pending } from "./cart-form";
import { SubmitButton } from "./submit-button";

/**
 * "Rate <product>" for one line of a Delivered order, in a native <details> like CancelOrder (works without
 * JavaScript). The stars are radio buttons, so a keyboard moves between them with the arrow keys.
 */
export function ReviewForm({ number, token, variantId, productName }: { number: string; token?: string; variantId: string; productName: string }) {
  const [state, action, pending] = useActionState(reviewAction, null);
  const [data, setData] = useState<FormData | null>(null);
  const id = `review-${variantId}`;
  return (
    <details className="panel" open={state?.error ? true : undefined}>
      <summary>Rate {productName}</summary>
      <Pending.Provider value={{ pending, data }}>
        <ActionForm action={action} onData={setData} className="stack" style={{ paddingTop: 12 }}>
          <input type="hidden" name="number" value={number} />
          {token && <input type="hidden" name="token" value={token} />}
          <input type="hidden" name="variantId" value={variantId} />
          <fieldset className="stars-in">
            <legend className="lbl">Your rating</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n}>
                <input type="radio" name="rating" value={n} />
                <span aria-hidden="true">★</span>
                <span className="sr-only">{n === 1 ? "1 star" : `${n} stars`}</span>
              </label>
            ))}
          </fieldset>
          <div className="field">
            <label htmlFor={id}>Your review (optional)</label>
            <textarea className="input" id={id} name="body" rows={3} maxLength={2000} />
          </div>
          {state?.error && (
            <p className="err" role="alert">
              {state.error}
            </p>
          )}
          <div>
            <SubmitButton className="btn sm" pendingLabel="Posting…">
              Post review
            </SubmitButton>
          </div>
        </ActionForm>
      </Pending.Provider>
    </details>
  );
}
