"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFlash } from "@/lib/flash";
import type { components } from "@/lib/schema";

const text = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const num = (form: FormData, k: string) => (text(form, k) === "" ? null : Number(text(form, k)));

/**
 * An IST calendar day (yyyy-MM-dd, as a date input posts it) at a wall-clock time, as a UTC instant: the API stores
 * timestamptz, which refuses a +05:30 offset (M6b gap, see handover). Anything else (a hand-posted "31/12/2026",
 * "2026-02-30") is null, so it becomes a field error instead of a RangeError from toISOString.
 */
function istInstant(day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const d = new Date(`${day}T${time}+05:30`);
  return Number.isNaN(d.getTime()) || istDay(d) !== day ? null : d.toISOString();
}
const istDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const BAD_DATE = "Enter a date as year, month and day.";

/** The form's dates are IST calendar days: Starts is the start of that day, Ends the very end of it (23:59:59.999). */
function body(form: FormData): components["schemas"]["DiscountRequest"] | FormState {
  const starts = text(form, "startsAt");
  const ends = text(form, "endsAt");
  const startsAt = starts ? istInstant(starts, "00:00:00.000") : null;
  const endsAt = ends ? istInstant(ends, "23:59:59.999") : null;
  if (starts && !startsAt) return { error: BAD_DATE, field: "startsAt" };
  if (ends && !endsAt) return { error: BAD_DATE, field: "endsAt" };
  return {
    code: text(form, "code"),
    type: text(form, "type") === "Percent" ? "Percent" : "Fixed",
    value: num(form, "value"),
    minSubtotal: num(form, "minSubtotal"),
    maxUses: num(form, "maxUses"),
    startsAt,
    endsAt,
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

const isError = (b: ReturnType<typeof body>): b is FormState => "field" in b;

export async function createDiscount(_: FormState, form: FormData): Promise<FormState> {
  const b = body(form);
  if (isError(b)) return b;
  const { response, error } = await api().POST("/admin/discounts", { body: b });
  if (!response.ok) return fail(error, response.status);
  redirect(withFlash("/discounts", "discount-created"));
}

export async function updateDiscount(id: string, _: FormState, form: FormData): Promise<FormState> {
  const b = body(form);
  if (isError(b)) return b;
  const { response, error } = await api().PUT("/admin/discounts/{id}", { params: { path: { id } }, body: b });
  if (!response.ok) return fail(error, response.status);
  redirect(withFlash("/discounts", "discount-saved"));
}

/** A discount that has been used answers 409 `in_use`: its message says to deactivate it instead. */
export async function deleteDiscount(id: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/discounts/{id}", { params: { path: { id } } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/discounts", "discount-deleted"));
}
