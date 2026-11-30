"use server";

import { redirect } from "next/navigation";
import type { ResetState } from "@/components/reset-form";
import { resetPassword, signIn } from "@/lib/account";

/** Sets the new password from the reset link, then signs in with it (spec §7.4) and opens the account. */
export async function resetAction(_: ResetState, data: FormData): Promise<ResetState> {
  const email = String(data.get("email") ?? "");
  const password = String(data.get("password") ?? "");
  const result = await resetPassword(email, String(data.get("code") ?? ""), password);
  if (result === "expired") return { expired: true };
  if (typeof result === "string") return { error: result };
  if (result) return result;
  // The password is set. If signing in with it fails now (locked out, a staff account, the API went away), the sign-in
  // form says the password changed.
  redirect((await signIn(email, password)) ? "/login?reset=1" : "/account");
}
