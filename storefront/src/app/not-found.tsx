import Link from "next/link";
import { PageEnter } from "@/components/motion/page-enter";
import { store } from "@/content/store";

export default function NotFound() {
  return (
    <PageEnter className="wrap stack">
      <h1 className="page-t">We can&apos;t find that page</h1>
      <p>The link may be old, or the product may no longer be sold.</p>
      <p>
        <Link className="btn" href="/products">
          {store.words.shopAll}
        </Link>
      </p>
    </PageEnter>
  );
}
