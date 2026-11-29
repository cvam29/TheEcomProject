"use server";

import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { clearSession, setSession, type Session } from "@/lib/session";
import type { FormState } from "@/components/action-form";
import { firstSection } from "../(admin)/nav";

const INCORRECT = "Email or password is incorrect."; // wrong password and blocked account look the same (API 401)
const NO_ACCESS = "This account doesn't have admin access. Ask the store owner to add you as staff.";
const UNREACHABLE = "Can't reach the store's API. Check that it's running, then try again.";
const TOO_MANY = "Too many attempts. Try again in a minute."; // the API's /auth rate limit (429)

// `email` lets the no-JavaScript re-render keep what was typed (hydrated forms keep it anyway).
export type LoginState = FormState & { email?: string };

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  let session: Session, landing: string;
  try {
    const auth = await api().POST("/auth/login", { body: { email, password } });
    if (!auth.data) {
      const status = auth.response.status;
      return { email, error: status === 429 ? TOO_MANY : status >= 500 ? UNREACHABLE : INCORRECT };
    }
    const me = await api().GET("/admin/me", { headers: { Authorization: `Bearer ${auth.data.accessToken}` } });
    if (!me.data) return { email, error: me.response.status >= 500 ? UNREACHABLE : NO_ACCESS };
    session = { accessToken: auth.data.accessToken, refreshToken: auth.data.refreshToken };
    landing = firstSection(me.data.permissions)?.href ?? "/"; // "/" tells a user with no sections so
  } catch {
    return { email, error: UNREACHABLE }; // network error: API down
  }
  await setSession(session);
  redirect(landing);
}

export async function logout() {
  await clearSession();
  redirect("/login");
}
