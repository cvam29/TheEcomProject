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
          <p className="legal-copy">
            {store.legal.name}
            <br />
            {store.legal.address}
            {gstin && (
              <>
                <br />
                GSTIN {gstin}
              </>
            )}
            {store.legal.licence && (
              <>
                <br />
                {store.legal.licence}
              </>
            )}
          </p>
        </div>
        <div className="stack tight">
          <b>Shop</b>
          <div>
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
        </div>
        <div className="stack tight">
          <b>Help</b>
          <div>
            {store.help.map((h) => (
              <Link key={h.slug} href={`/help/${h.slug}`}>
                {h.title}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
