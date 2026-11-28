"use server";

import { redirect } from "next/navigation";
import { api, problemMessage } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFlash } from "@/lib/flash";

const roles = (form: FormData) => form.getAll("roles").map(String);
const str = (form: FormData, k: string) => String(form.get(k) ?? "");

export async function createStaff(_: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().POST("/admin/staff", {
    body: { email: str(form, "email"), fullName: str(form, "fullName"), password: str(form, "password"), roles: roles(form) },
  });
  if (!response.ok) return { error: problemMessage(error) };
  redirect(withFlash("/staff", "staff-created"));
}

export async function updateStaff(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().PUT("/admin/staff/{id}", {
    params: { path: { id } },
    body: { fullName: str(form, "fullName"), roles: roles(form), isBlocked: form.get("isBlocked") === "on" },
  });
  if (!response.ok) return { error: problemMessage(error) };
  redirect(withFlash("/staff", "staff-saved"));
}
