import type { CSSProperties } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { ArrowRight, ArrowUpRight, FileCheck2, Truck, Wallet } from "lucide-react";
import { Failure } from "@/components/failure";
import { categoryHref } from "@/components/header";
import { LabelPanel } from "@/components/label-panel";
import { HeroMoment } from "@/components/motion/hero-moment";
import { PageEnter } from "@/components/motion/page-enter";
import { ProductCard } from "@/components/product-card";
import { ProductImage } from "@/components/product-image";
import { failureView } from "@/lib/api";
import { getAttributes, getCategories, getCollections, getProduct, getProducts, getSettings, type Settings } from "@/lib/catalog";
import { inr } from "@/lib/money";
import { store, tintFor } from "@/content/store";

/** Spec §7.1 home: the first collection (or, with none, the newest products), its first product as the hero. */
async function load() {
  const [settings, categories, collections, attributes] = await Promise.all([getSettings(), getCategories(), getCollections(), getAttributes()]);
  const collection = collections[0];
  // No `sort` with a collection: the API then keeps the collection's own order.
  const inCollection = collection ? (await getProducts({ collection: collection.slug, attrs: {} })).items : [];
  const shown = inCollection.length ? collection : undefined;
  const items = shown ? inCollection : (await getProducts({ sort: "newest", attrs: {} })).items;
  const lead = items[0] ? await getProduct(items[0].slug) : null;
  return { settings, categories, attributes, collection: shown, items: items.slice(0, 4), priceFrom: items[0]?.priceFrom ?? null, lead };
}

const PAY: Record<string, string> = { UPI: "UPI", COD: "cash on delivery", BankTransfer: "bank transfer" };
const orList = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}` : (words[0] ?? ""));

function Facts({ settings }: { settings: Settings }) {
  const pay = Object.keys(PAY).filter((m) => settings.paymentMethods.includes(m)).map((m) => PAY[m]);
  const delivery =
    settings.flatShipping > 0
      ? [`Delivery ${inr(settings.flatShipping)}`, settings.freeShippingOver > 0 ? `Free on orders over ${inr(settings.freeShippingOver)}` : "On every order"]
      : ["Free delivery", "On every order"];
  return (
    <section className="promise" aria-label="Store commitments">
      <p>
        <span className="promise-ico" aria-hidden="true">
          <Truck className="ico" />
        </span>
        <b>{delivery[0]}</b>
        <span className="muted small">{delivery[1]}</span>
      </p>
      {pay.length > 0 && (
        <p>
          <span className="promise-ico" aria-hidden="true">
            <Wallet className="ico" />
          </span>
          <b>Pay your way</b>
          <span className="muted small">{orList(pay).replace(/^./, (c) => c.toUpperCase())}</span>
        </p>
      )}
      {settings.gstin && (
        <p>
          <span className="promise-ico" aria-hidden="true">
            <FileCheck2 className="ico" />
          </span>
          <b>GST invoice with every order</b>
          <span className="muted small">Add your GSTIN at checkout for a business purchase</span>
        </p>
      )}
    </section>
  );
}

export default async function Home() {
  let data;
  try {
    data = await load();
  } catch (e) {
    unstable_rethrow(e);
    return <Failure view={failureView(e)} retry="/" />;
  }
  const { settings, categories, attributes, collection, items, priceFrom, lead } = data;
  const shopBy = attributes.find((a) => a.key === store.shopBy.attribute && a.options.length > 0);
  const listHref = collection ? `/products?collection=${encodeURIComponent(collection.slug)}` : "/products?sort=newest";
  const heroFacts = lead ? store.hero.facts.flatMap((key) => lead.attributes.filter((a) => a.key === key)) : [];

  return (
    <PageEnter className="wrap">
      <section className="hero">
        <div className="stack hero-copy">
          <span className="kicker">{collection ? collection.name : store.words.all}</span>
          <h1>{store.hero.title}</h1>
          <p className="lead">{store.hero.lead}</p>
          <p className="row">
            <Link className="btn" href="/products">
              {store.words.shopAll}
              <ArrowRight className="ico" aria-hidden="true" />
            </Link>
            {collection && (
              <Link className="btn ghost" href={listHref}>
                See {collection.name.toLowerCase()}
              </Link>
            )}
          </p>
        </div>
        {lead && (
          <HeroMoment>
            <Link
              className="hero-p"
              href={`/products/${lead.slug}`}
              style={{ "--c": tintFor(lead.variants[0]?.options) } as CSSProperties}
              aria-label={priceFrom === null ? lead.name : `${lead.name}, from ${inr(priceFrom)}`}
            >
              <ProductImage image={lead.images[0]} name={lead.name} tint={tintFor(lead.variants[0]?.options)} />
              <LabelPanel attributes={heroFacts} foot={lead.name} />
            </Link>
          </HeroMoment>
        )}
      </section>

      {shopBy && (
        <section className="stack wide" aria-labelledby="shop-by">
          <div className="section-head">
            <h2 id="shop-by">{store.shopBy.title}</h2>
          </div>
          <div className="goals">
            {shopBy.options.map((o, i) => (
              <Link key={o} href={`/products?${new URLSearchParams({ [shopBy.key]: o })}`}>
                <span className="goal-meta">
                  <span className="goal-idx" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{o}</span>
                </span>
                <ArrowUpRight className="ico goal-arrow" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {items.length > 0 && (
        <section className="stack wide" aria-labelledby="picks">
          <div className="section-head">
            <h2 id="picks">{collection ? collection.name : "New in"}</h2>
            <Link className="see-all" href={listHref}>
              See all
              <ArrowRight className="ico" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid four">
            {items.map((p) => (
              <ProductCard key={p.id} item={p} />
            ))}
          </div>
        </section>
      )}

      {categories.length > 0 && (
        <section className="stack wide" aria-labelledby="categories">
          <div className="section-head">
            <h2 id="categories">Categories</h2>
          </div>
          <div className="cats">
            {categories.map((c) => (
              <div key={c.slug}>
                <h3>
                  <Link href={categoryHref(c.slug)}>
                    <span>{c.name}</span>
                    <ArrowUpRight className="ico muted" aria-hidden="true" />
                  </Link>
                </h3>
                {c.children.length > 0 ? (
                  <div className="cat-links">
                    {c.children.map((k) => (
                      <Link key={k.slug} href={categoryHref(k.slug)}>
                        {k.name}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <span className="small muted">Explore {c.name.toLowerCase()}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <Facts settings={settings} />
    </PageEnter>
  );
}
