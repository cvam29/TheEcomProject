"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFlash } from "@/lib/flash";

/** Blocking also signs the customer out everywhere (the API rotates their security stamp). */
export async function setBlocked(id: string, _: FormState, form: FormData): Promise<FormState> {
  const isBlocked = form.has("isBlocked");
  const { response, error } = await api().PUT("/admin/customers/{id}/blocked", { params: { path: { id } }, body: { isBlocked } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash(`/customers/${id}`, isBlocked ? "customer-blocked" : "customer-unblocked"));
}
