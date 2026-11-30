"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import { withFlash } from "@/lib/flash";

export type Content = { subject: string; heading: string; body: string; buttonLabel: string | null };
export type Preview = { subject: string; html: string };
export type TemplateState = {
  error?: string;
  field?: string;
  /** What was posted, so a post without JavaScript comes back with it. */
  values?: Content & { isEnabled: boolean };
  preview?: Preview;
  /** After a test send: who it went to. */
  sent?: string;
};

const text = (form: FormData, k: string) => String(form.get(k) ?? "");

function content(form: FormData): Content {
  const button = text(form, "buttonLabel").trim();
  return { subject: text(form, "subject"), heading: text(form, "heading"), body: text(form, "body"), buttonLabel: button || null };
}

/** A 400 names its field (the first one is shown there). */
function fail(error: unknown, status: number) {
  const errors = (error as { errors?: Record<string, string[]> } | undefined)?.errors;
  if (status === 400 && errors) {
    const [field, messages] = Object.entries(errors)[0];
    return { error: messages.join(" "), field };
  }
  return formError(error, status);
}

/** The rendered sample (the API fills the words into the shared layout), or the reason it couldn't be. */
async function render(key: string, c: Content): Promise<{ preview?: Preview; error?: string; field?: string }> {
  const { data, error, response } = await api().POST("/admin/email-templates/{key}/preview", { params: { path: { key } }, body: c });
  return data ? { preview: { subject: data.subject, html: data.html } } : fail(error, response.status);
}

/** The live preview while typing (JavaScript only). */
export async function previewTemplate(key: string, c: Content) {
  return render(key, c);
}

/**
 * The form's one action. `intent=preview` (the no-JavaScript Preview button) and `intent=test` (send a test to yourself, with the words
 * as typed) re-render the form with the result; anything else saves and goes back to the list.
 */
export async function saveTemplate(key: string, prev: TemplateState, form: FormData): Promise<TemplateState> {
  const c = content(form);
  const values = { ...c, isEnabled: form.has("isEnabled") };
  const intent = form.get("intent");
  if (intent === "preview") {
    const r = await render(key, c);
    return { values, ...r, preview: r.preview ?? prev.preview };
  }
  if (intent === "test") {
    const { data, error, response } = await api().POST("/admin/email-templates/{key}/test", { params: { path: { key } }, body: c });
    if (!data) return { values, preview: prev.preview, ...fail(error, response.status) };
    return { values, preview: (await render(key, c)).preview ?? prev.preview, sent: data.to };
  }
  const { response, error } = await api().PUT("/admin/email-templates/{key}", { params: { path: { key } }, body: values });
  if (!response.ok) return { values, preview: prev.preview, ...fail(error, response.status) };
  redirect(withFlash("/email-templates", "template-saved"));
}
