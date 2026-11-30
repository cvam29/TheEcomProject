"use client";

import { useActionState, useState } from "react";
import { cancelOrderAction } from "@/app/orders/[number]/actions";
import { ActionForm } from "./action-form";
import { Pending } from "./cart-form";
import { SubmitButton } from "./submit-button";

/**
 * "Cancel this order" in a native <details> (no JavaScript needed to open it). A refused cancel's sentence shows
 * under the button, and the box comes back open with it, so it is seen without JavaScript too (a full-page post
 * re-renders the page with the box closed otherwise).
 */
export function CancelOrder({ number, token }: { number: string; token?: string }) {
  const [state, action, pending] = useActionState(cancelOrderAction, null);
  const [data, setData] = useState<FormData | null>(null);
  return (
    <details className="panel" open={state?.error ? true : undefined}>
      <summary>Cancel this order</summary>
      <div className="stack" style={{ paddingTop: 12 }}>
        <p>Cancelling can&apos;t be undone. You would need to place the order again.</p>
        <Pending.Provider value={{ pending, data }}>
          <ActionForm action={action} onData={setData} className="row">
            <input type="hidden" name="number" value={number} />
            {token && <input type="hidden" name="token" value={token} />}
            <SubmitButton className="btn sm" pendingLabel="Cancelling…">
              Yes, cancel the order
            </SubmitButton>
          </ActionForm>
        </Pending.Provider>
        {state?.error && (
          <p className="err" role="alert">
            {state.error}
          </p>
        )}
      </div>
    </details>
  );
}
