"use client";

import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "border-border bg-surface text-ink",
  success: "border-success/25 bg-success-tint text-success",
  danger: "border-danger/25 bg-danger-tint text-danger",
};

/** Inline banner. success is announced politely (role=status), danger assertively (role=alert), neutral not at all. */
export function Notice({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  const role = tone === "success" ? "status" : tone === "danger" ? "alert" : undefined;
  return (
    <div role={role} className={cn("rounded-lg border px-4 py-3", tones[tone])}>
      {children}
    </div>
  );
}

/**
 * The one-shot success message after a save (see lib/flash.ts). Drops `?saved=` from the address bar once shown,
 * so a reload or a shared link doesn't repeat it.
 */
export function FlashNotice({ message }: { message?: string }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("saved")) return;
    url.searchParams.delete("saved");
    window.history.replaceState(null, "", url);
  }, []);
  return message ? <Notice tone="success">{message}</Notice> : null;
}
