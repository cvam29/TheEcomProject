"use client";

import { useEffect } from "react";

/** Takes a one-time search param (e.g. `placed`) out of the address bar once the page has shown it, so a bookmark or reload doesn't repeat it. */
export function DropParam({ name }: { name: string }) {
  useEffect(() => {
    const url = new URL(location.href);
    if (!url.searchParams.has(name)) return;
    url.searchParams.delete(name);
    history.replaceState(null, "", url); // Next.js keeps its router in step with a native replaceState
  }, [name]);
  return null;
}
