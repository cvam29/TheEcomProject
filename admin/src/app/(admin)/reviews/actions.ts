"use server";

import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { withFailure, withFlash } from "@/lib/flash";

/** Hide or Unhide one review: a plain form post (works without JavaScript) back to the same page of the list. */
export async function setReviewHidden(form: FormData) {
  const id = String(form.get("id") ?? "");
  const hide = form.get("hide") === "1";
  const page = Number(form.get("page")) > 1 ? `/reviews?page=${Number(form.get("page"))}` : "/reviews";
  const path = hide ? "/admin/reviews/{id}/hide" : "/admin/reviews/{id}/unhide";
  const { response } = await api().POST(path, { params: { path: { id } } });
  redirect(response.ok ? withFlash(page, hide ? "review-hidden" : "review-shown") : withFailure(page, response.status));
}
