"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Form from "next/form";
import { useSearchParams } from "next/navigation";

/**
 * The listing's filter form: a GET form to /products, so without JavaScript "Apply filters" submits it as is. With
 * JavaScript a ticked box or a new sort submits it at once, as a client-side navigation that keeps the scroll
 * position; the price boxes wait for Enter or "Apply filters".
 */
export function FilterForm({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLFormElement>(null);
  const params = useSearchParams().toString();
  const shown = useRef(params);
  useEffect(() => {
    if (shown.current === params) return;
    shown.current = params;
    // Chips, "Clear all", category links and Back change the URL without the form: put its fields back to what the
    // server now renders as their defaults. React never updates a select's default, so the select takes data-value.
    const form = ref.current;
    if (!form) return;
    form.reset();
    for (const s of form.querySelectorAll<HTMLSelectElement>("select[data-value]")) s.value = s.dataset.value!;
  }, [params]);
  return (
    <Form
      ref={ref}
      action="/products"
      scroll={false}
      onChange={(e) => {
        const t: EventTarget = e.target;
        if ((t instanceof HTMLInputElement && t.type === "checkbox") || t instanceof HTMLSelectElement) e.currentTarget.requestSubmit();
      }}
    >
      {children}
    </Form>
  );
}
