"use server";

import { redirect } from "next/navigation";
import { api, problemMessage } from "@/lib/api";
import type { FormState } from "@/components/form";

const body = (form: FormData) => ({
  name: String(form.get("name") ?? ""),
  permissions: form.getAll("permissions").map(String),
});

export async function createRole(_: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().POST("/admin/roles", { body: body(form) });
  if (!response.ok) return { error: problemMessage(error) };
  redirect("/roles");
}

export async function updateRole(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().PUT("/admin/roles/{id}", { params: { path: { id } }, body: body(form) });
  if (!response.ok) return { error: problemMessage(error) };
  redirect("/roles");
}

export async function deleteRole(id: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/roles/{id}", { params: { path: { id } } });
  if (!response.ok) return { error: problemMessage(error) };
  redirect("/roles");
}
