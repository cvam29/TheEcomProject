import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown, ChevronUp, Package, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { failureMessage, flashMessage } from "@/lib/flash";
import { DeleteCard } from "@/components/delete-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FlashNotice, Notice } from "@/components/ui/notice";
import { StatusDot } from "@/components/ui/status-dot";
import { deleteCollection, setCollectionProducts, updateCollection } from "../actions";
import { CollectionForm } from "../collection-form";

const head = "border-b border-line bg-tint px-5 py-2.5 text-xs font-medium whitespace-nowrap text-ink-muted";

function Thumb({ image }: { image: string | null }) {
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element -- blob URLs of any size, shown as thumbnails
    <img src={image} alt="" className="size-8 shrink-0 rounded-lg border border-line object-cover" />
  ) : (
    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-canvas text-ink-muted">
      <Package size={16} strokeWidth={1.5} />
    </span>
  );
}

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function CollectionPage({ params, searchParams }: PageProps<"/collections/[id]">) {
  const me = await requirePermission(["products.view", "products.manage"]);
  const manage = can(me, "products.manage");
  const { id } = await params;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const [{ data: c }, found] = await Promise.all([
    api().GET("/admin/collections/{id}", { params: { path: { id } } }),
    manage && q ? api().GET("/admin/products", { params: { query: { q, pageSize: 8 } } }) : null,
  ]);
  if (!c) notFound();
  const ids = c.products.map((p) => p.id);
  const matches = found?.data?.items.filter((p) => !ids.includes(p.id)) ?? [];
  const failure = failureMessage(sp.failed);
  const save = setCollectionProducts.bind(null, id);

  // The product list sits in the main column of the collection's form, but adding, removing and reordering save at
  // once through their own small forms (rendered after it; forms can't nest). Each button names its form with
  // `form="…"`. Every form posts the whole new order (`ids`), so all of it works without JavaScript.
  const forms: { key: string; ids: string[]; q?: string }[] = [];
  const formFor = (key: string, next: string[], keepQ?: boolean) => {
    forms.push({ key, ids: next, q: keepQ ? q : undefined });
    return `cp-${key}`;
  };
  const swapped = (i: number, j: number) => {
    const next = [...ids];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  };
  const move = (name: string, i: number, dir: "up" | "down") => {
    const j = dir === "up" ? i - 1 : i + 1;
    const ok = j >= 0 && j < ids.length;
    const Icon = dir === "up" ? ChevronUp : ChevronDown;
    return (
      <Button
        type="submit"
        form={ok ? formFor(`${dir}-${ids[i]}`, swapped(i, j)) : undefined}
        variant="ghost"
        size="sm"
        disabled={!ok}
        aria-label={`Move ${name} ${dir}`}
        title={`Move ${dir}`}
      >
        <Icon aria-hidden strokeWidth={1.5} />
      </Button>
    );
  };

  const products = (
    <div id="products" className="scroll-mt-6">
      <Card title="Products" actions={<p className="text-[13px] text-ink-muted">Shown in this order in the storefront</p>} flush>
        {failure && (
          <div className="px-5 pt-4">
            <Notice tone="danger">{failure}</Notice>
          </div>
        )}
        {c.products.length === 0 ? (
          <p className="px-5 py-6 text-center text-ink-muted">{manage ? "No products yet. Search below to add some." : "No products in this collection yet."}</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className={head}>
                    Product
                  </th>
                  <th scope="col" className={`${head} max-sm:hidden`}>
                    Status
                  </th>
                  {manage && (
                    <th scope="col" className={`${head} max-sm:px-2`}>
                      <span className="sr-only">Order and remove</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {c.products.map((p, i) => (
                  <tr key={p.id} className="h-[52px] border-b border-line last:border-b-0">
                    <td className="px-5 py-2">
                      <span className="flex items-center gap-3">
                        <Thumb image={p.image} />
                        <Link href={`/products/${p.id}`} className="rounded-sm font-medium">
                          {p.name}
                        </Link>
                      </span>
                    </td>
                    <td className="px-5 whitespace-nowrap max-sm:hidden">
                      <StatusDot tone={p.status === "Active" ? "success" : "idle"}>{p.status}</StatusDot>
                    </td>
                    {manage && (
                      <td className="px-2 sm:pr-5">
                        <div className="flex items-center justify-end gap-1">
                          {move(p.name, i, "up")}
                          {move(p.name, i, "down")}
                          <Button type="submit" form={formFor(`remove-${p.id}`, ids.filter((x) => x !== p.id))} size="sm" aria-label={`Remove ${p.name}`}>
                            Remove
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {manage && (
          <div className="grid gap-2 border-t border-line p-3">
            <div className="flex gap-2">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Search products to add</span>
                <Search aria-hidden size={16} strokeWidth={1.5} className="absolute top-2.5 left-3 text-ink-muted" />
                <Input form="cp-search" type="search" name="q" defaultValue={q} placeholder="Search products to add" className="pl-9" />
              </label>
              <Button type="submit" form="cp-search">
                Search
              </Button>
            </div>
            {q &&
              (matches.length === 0 ? (
                <p className="px-2 text-[13px] text-ink-muted">No other products match &ldquo;{q}&rdquo;.</p>
              ) : (
                <ul className="grid">
                  {matches.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-hover">
                      <Thumb image={p.image} />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      <Button type="submit" form={formFor(`add-${p.id}`, [...ids, p.id], true)} size="sm" aria-label={`Add ${p.name}`}>
                        <Plus aria-hidden strokeWidth={1.5} />
                        Add
                      </Button>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        )}
      </Card>
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      <FlashNotice message={flashMessage(sp.saved)} />
      <CollectionForm action={updateCollection.bind(null, id)} manage={manage} collection={{ ...c, productCount: c.products.length }}>
        {products}
      </CollectionForm>
      {manage && (
        <>
          <form id="cp-search" action={`/collections/${id}#products`} hidden />
          {forms.map((f) => (
            <form key={f.key} id={`cp-${f.key}`} action={save} hidden>
              {f.ids.map((x) => (
                <input key={x} type="hidden" name="ids" value={x} />
              ))}
              {f.q && <input type="hidden" name="q" value={f.q} />}
            </form>
          ))}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <DeleteCard action={deleteCollection.bind(null, id)} label="Delete collection" help="The products themselves stay in the store." />
          </div>
        </>
      )}
    </div>
  );
}
