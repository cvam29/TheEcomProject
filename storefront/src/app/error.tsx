"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { usePathname } from "next/navigation";

/** An unexpected failure while rendering a page: a plain retry page, never a stack trace. */
export default function Error({ retry }: { error: unknown; retry: () => void }) {
  const pathname = usePathname();
  return (
    <div className="wrap stack">
      <h1 className="page-t">We can&apos;t reach the shop right now</h1>
      <p>Try again in a minute.</p>
      <p className="row">
        {/* A real link reloads the page with JavaScript off; with it on, retry() re-renders in place. */}
        <a
          className="btn"
          href={pathname}
          onClick={(e) => {
            e.preventDefault();
            retry();
          }}
        >
          Try again
        </a>
        <Link className="btn ghost" href="/">
          Go to the home page
        </Link>
      </p>
    </div>
  );
}
