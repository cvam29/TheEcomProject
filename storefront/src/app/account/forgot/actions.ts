"use server";

import { redirect } from "next/navigation";
import type { EmailState } from "@/components/email-form";
import { askForEmail } from "@/lib/account";

/** Forgot password: the API emails a reset link if the address has a confirmed account; the page says the same either way. */
export async function forgotAction(_: EmailState, data: FormData): Promise<EmailState> {
  const email = String(data.get("email") ?? "").trim();
  if (!email) return { email, error: "Enter your email address" };
  const error = await askForEmail("/auth/forgotPassword", email);
  if (error) return { email, error };
  redirect("/account/forgot?sent=1");
}
