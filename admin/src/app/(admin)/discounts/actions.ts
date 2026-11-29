"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFlash } from "@/lib/flash";
import type { components } from "@/lib/schema";

const text = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const num = (form: FormData, k: string) => (text(form, k) === "" ? null : Number(text(form, k)));

/** An IST wall-clock time as a UTC instant: the API stores timestamptz, which refuses a +05:30 offset (M6b gap, see handover). */
const istInstant = (local: string) => new Date(`${local}+05:30`).toISOString();

/** The form's dates are IST calendar days: Starts is the start of that day, Ends the end of it. */
function body(form: FormData): components["schemas"]["DiscountRequest"] {
  const starts = text(form, "startsAt");
  const ends = text(form, "endsAt");
  return {
    code: text(form, "code"),
    type: text(form, "type") === "Percent" ? "Percent" : "Fixed",
    value: num(form, "value"),
    minSubtotal: num(form, "minSubtotal"),
    maxUses: num(form, "maxUses"),
    startsAt: starts ? istInstant(`${starts}T00:00:00`) : null,
    endsAt: ends ? istInstant(`${ends}T23:59:59`) : null,
    isActive: form.has("isActive"), // sent explicitly: an unticked box sends nothing
  };
}

/** Validation errors name their field (the first one is shown there); a duplicate code reads in plain words. */
function fail(error: unknown, status: number): FormState {
  const errors = (error as { errors?: Record<string, string[]> } | undefined)?.errors;
  if (status === 400 && errors) {
    const [field, messages] = Object.entries(errors)[0];
    return { error: messages.join(" "), field };
  }
  const e = formError(error, status);
  return e.field === "code" ? { error: "That code is already in use.", field: "code" } : e;
}

export async function createDiscount(_: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().POST("/admin/discounts", { body: body(form) });
  if (!response.ok) return fail(error, response.status);
  redirect(withFlash("/discounts", "discount-created"));
}

export async function updateDiscount(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().PUT("/admin/discounts/{id}", { params: { path: { id } }, body: body(form) });
  if (!response.ok) return fail(error, response.status);
  redirect(withFlash("/discounts", "discount-saved"));
}

/** A discount that has been used answers 409 `in_use`: its message says to deactivate it instead. */
export async function deleteDiscount(id: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/discounts/{id}", { params: { path: { id } } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/discounts", "discount-deleted"));
}
