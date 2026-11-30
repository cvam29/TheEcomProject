"use server";

import { redirect } from "next/navigation";
import type { AuthState } from "@/components/auth-form";
import { signIn } from "@/lib/account";
import { clearSession, safeNext } from "@/lib/session";

/** Sign in (spec §7.4), then on to `next` when it is a path on this site, else /account. */
export async function signInAction(_: AuthState, data: FormData): Promise<AuthState> {
  const email = String(data.get("email") ?? "").trim();
  const error = await signIn(email, String(data.get("password") ?? ""));
  if (error) return { email, error };
  redirect(safeNext(data.get("next") as string | null));
}

/** Sign out: clears sf_session (the customer's cart stays on the server for next time), then the home page. */
export async function signOutAction() {
  await clearSession();
  redirect("/");
}
