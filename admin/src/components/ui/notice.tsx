"use client";

import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Toast } from "@/components/motion/toast";

const tones = {
  neutral: "border-line bg-surface text-ink",
  danger: "border-danger/25 bg-danger-tint text-danger",
};

/** Inline banner: a form error (danger, role=alert) or a fact about the page (neutral, not announced). */
export function Notice({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={cn("rounded-xl border px-4 py-3", tones[tone])}>
      {children}
    </div>
  );
}

/**
 * The one-shot confirmation after a save (see lib/flash.ts), shown as a Toast. Drops `?saved=` from the address bar
 * once shown, so a reload or a shared link doesn't repeat it.
 */
export function FlashNotice({ message }: { message?: string }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("saved")) return;
    url.searchParams.delete("saved");
    window.history.replaceState(null, "", url);
  }, []);
  return message ? <Toast>{message}</Toast> : null;
}
