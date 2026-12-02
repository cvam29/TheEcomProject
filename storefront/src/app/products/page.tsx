import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { Failure } from "@/components/failure";
import { FilterForm } from "@/components/filter-form";
import { categoryHref } from "@/components/header";
import { PageEnter } from "@/components/motion/page-enter";
import { Notice } from "@/components/notice";
import { ProductCard } from "@/components/product-card";
import { failureView } from "@/lib/api";
import {
  getAttributes,
  getCategories,
  getCollections,
  getProducts,
  PAGE_SIZE,
  parseProductQuery,
  SORTS,
  type Category,
  type Collection,
  type ProductQuery,
} from "@/lib/catalog";
import { inr } from "@/lib/money";
import { store } from "@/content/store";

type SearchParams = Awaited<PageProps<"/products">["searchParams"]>;

/** The page's title, as the mock-up words it: the search, else the collection, else the category, else everything. */
function titleOf(q: ProductQuery, categories: Category[], collections: Collection[]) {
  if (q.q) return `Results for “${q.q}”`;
  const collection = q.collection && collections.find((c) => c.slug === q.collection)?.name;
  const category = q.category && categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === q.category)?.name;
  return collection || category || store.words.all;
}

/** The listing URL for a query; page 1 is left out. */
function hrefOf(q: ProductQuery) {
  const p = new URLSearchParams();
  for (const key of ["category", "collection", "q", "sort"] as const) if (q[key]) p.set(key, q[key]);
  for (const [key, values] of Object.entries(q.attrs)) for (const v of values) p.append(key, v);
  for (const key of ["minPrice", "maxPrice", "page"] as const) if (q[key] !== undefined && !(key === "page" && q[key] === 1)) p.set(key, String(q[key]));
  return p.size ? `/products?${p}` : "/products";
}

export async function generateMetadata({ searchParams }: PageProps<"/products">): Promise<Metadata> {
  try {
    const [categories, collections] = await Promise.all([getCategories(), getCollections()]);
    return { title: titleOf(parseProductQuery(await searchParams, []), categories, collections) };
  } catch (e) {
    unstable_rethrow(e);
    return {};
  }
}

async function load(sp: SearchParams) {
  const [attributes, categories, collections] = await Promise.all([getAttributes(), getCategories(), getCollections()]);
  // Only attributes with options become checkboxes (a Text attribute such as a brand can't be offered as a list).
  const filters = attributes.filter((a) => a.options.length > 0);
  const query = parseProductQuery(sp, filters.map((a) => a.key));
  return { filters, categories, collections, query, results: await getProducts(query) };
}

/** Spec §7.1 listing: a GET filter form built from /store/attributes, removable chips, 24 a page. */
export default async function Products({ searchParams }: PageProps<"/products">) {
  const sp = await searchParams;
  let data;
  try {
    data = await load(sp);
  } catch (e) {
    unstable_rethrow(e);
    const retry = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x])));
    return <Failure view={failureView(e)} retry={retry.size ? `/products?${retry}` : "/products"} />;
  }
  const { filters, categories, collections, query, results } = data;
  const { items, total } = results;
  const page = query.page ?? 1;

  // One chip per active filter, each linking to this listing without it (and back to page 1).
  const chips = [
    ...filters.flatMap((f) =>
      (query.attrs[f.key] ?? []).map((v) => ({
        key: `${f.key}=${v}`,
        label: v,
        href: hrefOf({ ...query, page: 1, attrs: { ...query.attrs, [f.key]: query.attrs[f.key].filter((x) => x !== v) } }),
      })),
    ),
    ...(query.minPrice !== undefined ? [{ key: "minPrice", label: `From ${inr(query.minPrice)}`, href: hrefOf({ ...query, page: 1, minPrice: undefined }) }] : []),
    ...(query.maxPrice !== undefined ? [{ key: "maxPrice", label: `Up to ${inr(query.maxPrice)}`, href: hrefOf({ ...query, page: 1, maxPrice: undefined }) }] : []),
  ];
  const everything = !query.category && !query.collection && !query.q;
  const catLink = (c: { name: string; slug: string }, sub = false) => (
    <Link key={c.slug} className={sub ? "c sub" : "c"} href={categoryHref(c.slug)} aria-current={c.slug === query.category ? "page" : undefined}>
      {c.name}
    </Link>
  );
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = first + items.length - 1;

  return (
    <PageEnter className="wrap stack wide">
      <div className="stack tight">
        <h1 className="page-t">{titleOf(query, categories, collections)}</h1>
        <p className="muted">
          {total} {total === 1 ? "product" : "products"}
        </p>
      </div>
      <div className="listing">
        <details className="filters">
          <summary className="btn ghost block">
            <SlidersHorizontal className="ico" aria-hidden="true" />
            Filter and sort{chips.length > 0 && ` (${chips.length})`}
          </summary>
          <FilterForm>
            {(["category", "collection", "q"] as const).map((key) => query[key] && <input key={key} type="hidden" name={key} value={query[key]} />)}
            <div className="field">
              <label htmlFor="f-sort">Sort by</label>
              <select className="input" id="f-sort" name="sort" defaultValue={query.sort ?? "newest"} data-value={query.sort ?? "newest"}>
                {SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <fieldset>
              <legend>Category</legend>
              <Link className="c" href="/products" aria-current={everything ? "page" : undefined}>
                {store.words.all}
              </Link>
              {categories.map((c) => [catLink(c), ...c.children.map((k) => catLink(k, true))])}
            </fieldset>
            {filters.map((f) => (
              <fieldset key={f.key}>
                <legend>{f.label}</legend>
                {f.options.map((o) => (
                  <label key={o} className="check">
                    <input type="checkbox" name={f.key} value={o} defaultChecked={query.attrs[f.key]?.includes(o) ?? false} />
                    {o}
                  </label>
                ))}
              </fieldset>
            ))}
            <fieldset>
              <legend>Price</legend>
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <input className="input" name="minPrice" inputMode="numeric" placeholder="Min ₹" aria-label="Minimum price" defaultValue={query.minPrice ?? ""} />
                <input className="input" name="maxPrice" inputMode="numeric" placeholder="Max ₹" aria-label="Maximum price" defaultValue={query.maxPrice ?? ""} />
              </div>
            </fieldset>
            <button className="btn ghost sm block">Apply filters</button>
          </FilterForm>
        </details>
        <div className="stack">
          {chips.length > 0 && (
            <div className="chips">
              {chips.map((c) => (
                <Link key={c.key} href={c.href} aria-label={`Remove filter ${c.label}`}>
                  {c.label}
                  <X className="ico" aria-hidden="true" />
                </Link>
              ))}
              <Link href={hrefOf({ category: query.category, collection: query.collection, q: query.q, attrs: {} })}>Clear all</Link>
            </div>
          )}
          {total > 0 ? (
            <>
              {items.length > 0 && (
                <div className="grid">
                  {items.map((p) => (
                    <ProductCard key={p.id} item={p} />
                  ))}
                </div>
              )}
              <div className="spread" style={{ paddingTop: 12, borderTop: "1px solid var(--line)" }}>
                {items.length > 0 && (
                  <p className="small muted">
                    Showing {first} to {last} of {total}
                  </p>
                )}
                {/* page > 1 too: a stale ?page past the last one gets a way back to the last page */}
                {(total > PAGE_SIZE || page > 1) && (
                  <p className="row">
                    {page > 1 && (
                      <Link className="btn ghost sm" href={hrefOf({ ...query, page: Math.min(page - 1, Math.ceil(total / PAGE_SIZE)) })}>
                        Previous
                      </Link>
                    )}
                    {last < total && (
                      <Link className="btn ghost sm" href={hrefOf({ ...query, page: page + 1 })}>
                        Next
                      </Link>
                    )}
                  </p>
                )}
              </div>
            </>
          ) : (
            <Notice>
              <b>Nothing matches these filters</b>
              <p>
                Remove a filter, or <Link href="/products">see {store.words.all.toLowerCase()}</Link>
              </p>
            </Notice>
          )}
        </div>
      </div>
    </PageEnter>
  );
}
