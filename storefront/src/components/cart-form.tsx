"use client";

import { createContext, useActionState, useState, type ReactNode } from "react";
import { ActionForm } from "./action-form";

/** What a cart Server Action answers when it doesn't redirect: the sentence to show. */
export type CartState = { error?: string } | null;
export type CartAction = (state: CartState, data: FormData) => Promise<CartState>;

/** The pending submission of the CartForm around a SubmitButton: whether one is being sent, and its data. */
export const Pending = createContext<{ pending: boolean; data: FormData | null } | null>(null);

/**
 * A cart change: an ActionForm posting to a Server Action that redirects back on success (so it works without
 * JavaScript) and otherwise returns the error, shown under the form. Its SubmitButtons are disabled while it is
 * being sent, and the pressed one says what is happening.
 */
export function CartForm({ action, className, children }: { action: CartAction; className?: string; children: ReactNode }) {
  const [state, formAction, pending] = useActionState(action, null);
  const [data, setData] = useState<FormData | null>(null);
  return (
    <>
      <Pending.Provider value={{ pending, data }}>
        <ActionForm action={formAction} onData={setData} className={className}>
          {children}
        </ActionForm>
      </Pending.Provider>
      {state?.error && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
    </>
  );
}
