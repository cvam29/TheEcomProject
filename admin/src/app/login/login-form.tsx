"use client";

import { useActionState, useState, type KeyboardEvent } from "react";
import { ActionForm } from "@/components/action-form";
import { login } from "./actions";

const input =
  "focus-tape h-11 w-full rounded-lg border border-ink-muted bg-white px-3 text-base text-ink outline-none focus-visible:border-ink";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const capsLock = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState("CapsLock"));
  // Both fields point at the error: the API doesn't say which one was wrong.
  const invalid = state.error ? ({ "aria-invalid": true, "aria-describedby": "login-error" } as const) : {};

  return (
    <ActionForm action={action} className="mt-8 space-y-5">
      <div className="space-y-2">
        <label htmlFor="email" className="block font-medium">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" autoFocus required defaultValue={state.email} className={input} {...invalid} />
      </div>
      {/* DOM order label, input, toggle keeps Tab order password -> Show; the grid puts Show on the label row. */}
      <div className="grid grid-cols-[1fr_auto] gap-y-2">
        <label htmlFor="password" className="font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type={show ? "text" : "password"}
          autoComplete="current-password"
          required
          onKeyDown={capsLock}
          onKeyUp={capsLock}
          {...invalid}
          className={`${input} col-span-2`}
        />
        <button
          type="button"
          aria-pressed={show}
          aria-controls="password"
          onClick={() => setShow(!show)}
          className="focus-tape col-start-2 row-start-1 rounded-sm px-1 text-sm font-medium text-ink underline underline-offset-4 outline-none"
        >
          {show ? "Hide" : "Show"}
        </button>
        <p aria-live="polite" className="col-span-2 text-sm text-ink-muted empty:hidden">
          {caps ? "Caps Lock is on." : ""}
        </p>
      </div>
      <div id="login-error" role="alert" className="text-danger empty:hidden">
        {state.error}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="focus-tape h-11 w-full rounded-lg bg-tape font-semibold text-ink outline-none hover:brightness-95 disabled:cursor-progress"
      >
        {pending ? "Logging in…" : "Log in"}
      </button>
    </ActionForm>
  );
}
