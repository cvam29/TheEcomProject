"use server";

import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { clearSession, setSession } from "@/lib/session";
import type { FormState } from "@/components/form";

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const { data } = await api().POST("/auth/login", { body: { email, password } });
  if (!data) return { error: "Invalid email or password" };

  const me = await api().GET("/admin/me", { headers: { Authorization: `Bearer ${data.accessToken}` } });
  if (!me.data) return { error: "This account has no admin access" };

  await setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken });
  redirect("/");
}

export async function logout() {
  await clearSession();
  redirect("/login");
}
