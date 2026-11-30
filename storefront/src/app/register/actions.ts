"use server";

import { redirect } from "next/navigation";
import type { AuthState } from "@/components/auth-form";
import { signIn } from "@/lib/account";
import { api, ApiError, failureView } from "@/lib/api";
import { safeNext } from "@/lib/session";

/** Identity's messages end with a full stop; the storefront's don't. */
const plain = (messages: string[]) => messages.map((m) => m.replace(/\.$/, "")).join(". ");

/**
 * Create account (spec §7.1): /auth/register, then sign in straight away (the API doesn't require a confirmed email;
 * the Welcome email carries the confirm link). Identity's password rules go next to the password, a taken or bad
 * email next to the email; the email is kept, the password never is.
 */
export async function registerAction(_: AuthState, data: FormData): Promise<AuthState> {
  const email = String(data.get("email") ?? "").trim();
  const password = String(data.get("password") ?? "");
  try {
    const res = await api().POST("/auth/register", { body: { email, password } });
    if (!res.response.ok) {
      const failure = new ApiError(res.response.status, res.error);
      const errors = Object.entries(failure.problem.errors ?? {});
      if (errors.length === 0) return { email, error: failureView(failure).message };
      const taken = errors.some(([k]) => k.startsWith("Duplicate"));
      const pw = errors.filter(([k]) => k.startsWith("Password")).flatMap(([, v]) => v);
      const other = errors.filter(([k]) => !k.startsWith("Password") && !k.startsWith("Duplicate")).flatMap(([, v]) => v);
      return {
        email,
        errors: {
          email: taken ? "There is already an account with this email. Sign in instead" : other.length ? plain(other) : undefined,
          password: pw.length ? plain(pw) : undefined,
        },
      };
    }
  } catch (e) {
    return { email, error: failureView(e).message };
  }
  const error = await signIn(email, password);
  if (error) return { email, error };
  redirect(safeNext(data.get("next") as string | null));
}
