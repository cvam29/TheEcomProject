import Link from "next/link";
import type { Category, Collection } from "@/lib/catalog";
import { store } from "@/content/store";
import { categoryHref } from "./header";

/** The store's legal lines (content file, GSTIN from settings), the shop's sections and the help pages. */
export function Footer({ name, gstin, categories, collections }: { name: string; gstin: string | null; categories: Category[]; collections: Collection[] }) {
  return (
    <footer>
      <div className="wrap cols">
        <div className="stack tight">
          <span className="logo">{name}</span>
          <p>
            {store.legal.name}
            <br />
            {store.legal.address}
            {gstin && (
              <>
                <br />
                GSTIN {gstin}
              </>
            )}
            <br />
            {store.legal.licence}
          </p>
        </div>
        <div>
          <b>Shop</b>
          {categories.map((c) => (
            <Link key={c.slug} href={categoryHref(c.slug)}>
              {c.name}
            </Link>
          ))}
          {collections.map((c) => (
            <Link key={c.slug} href={`/products?collection=${encodeURIComponent(c.slug)}`}>
              {c.name}
            </Link>
          ))}
        </div>
        <div>
          <b>Help</b>
          {store.help.map((h) => (
            <Link key={h.slug} href={`/help/${h.slug}`}>
              {h.title}
            </Link>
          ))}
        </div>
      </div>
    </footer>
  );
}
