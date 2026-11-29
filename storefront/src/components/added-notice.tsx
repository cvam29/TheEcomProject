"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";

/**
 * "Added to cart", which the product page renders after Add to cart (`?added=1`). It is visible in the server HTML,
 * so it shows without JavaScript. With JavaScript it fades after 3.5s (a CSS transition, none under reduced motion)
 * and `added` leaves the URL, so a reload or a copied link doesn't show it again. It runs after every render, so a
 * second add (the page rendered with `added` again) shows it again.
 */
export function AddedNotice() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.classList.add("on");
    const timer = setTimeout(() => {
      el?.classList.remove("on");
      const url = new URL(location.href);
      if (url.searchParams.has("added")) {
        url.searchParams.delete("added");
        history.replaceState(null, "", url); // Next.js keeps its router in step with a native replaceState
      }
    }, 3500);
    return () => clearTimeout(timer);
  });
  return (
    <div ref={ref} className="toast on" role="status">
      Added to cart
      <Link href="/cart">View cart</Link>
    </div>
  );
}
