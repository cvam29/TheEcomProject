"use server";

import { redirect } from "next/navigation";
import type { EmailState } from "@/components/email-form";
import { askForEmail } from "@/lib/account";

/** Sends a new confirm link (the API doesn't say whether the address has an account), then "Check your email". */
export async function resendAction(_: EmailState, data: FormData): Promise<EmailState> {
  const email = String(data.get("email") ?? "").trim();
  if (!email) return { email, error: "Enter your email address" };
  const error = await askForEmail("/auth/resendConfirmationEmail", email);
  if (error) return { email, error };
  redirect("/account/confirm?sent=1");
}
