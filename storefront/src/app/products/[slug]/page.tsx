import { Fragment, type CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { ArrowLeft, Banknote, FileCheck2, Truck } from "lucide-react";
import { AddedNotice } from "@/components/added-notice";
import { CartForm } from "@/components/cart-form";
import { Failure } from "@/components/failure";
import { categoryHref } from "@/components/header";
import { LabelPanel } from "@/components/label-panel";
import { Mark } from "@/components/mark";
import { PageEnter } from "@/components/motion/page-enter";
import { Tint } from "@/components/motion/tint";
import { Price } from "@/components/price";
import { ProductCard } from "@/components/product-card";
import { ProductImage } from "@/components/product-image";
import { QtyLinks } from "@/components/qty-stepper";
import { SubmitButton } from "@/components/submit-button";
import { failureView } from "@/lib/api";
import { getProduct, getProducts, getReviews, getSettings, type Settings } from "@/lib/catalog";
import { shortDate } from "@/lib/orders";
import { inr } from "@/lib/money";
import { optionGroups, resolveVariant, type Variant } from "@/lib/variants";
import { markFor, store, tintFor } from "@/content/store";
import { addToCartAction } from "./actions";

const AVAILABILITY: Record<string, [string, string]> = {
  InStock: ["In stock", ""],
  Low: ["Only a few left", "warn"],
  OutOfStock: ["Out of stock", "off"],
};

/** The variant whose options are exactly these. */
const exact = (variants: Variant[], options: Record<string, string>) =>
  variants.find((v) => Object.entries(v.options).every(([k, value]) => options[k] === value));

/** Stars out of five, read out as `label`. */
const Stars = ({ rating, label }: { rating: number; label: string }) => (
  <span className="stars" role="img" aria-label={label}>
    {"★".repeat(Math.round(rating))}
    <span className="off">{"★".repeat(5 - Math.round(rating))}</span>
  </span>
);

/** The delivery line, with the home page's rules for no shipping charge and no free-delivery threshold. */
const deliveryTerms = ({ flatShipping, freeShippingOver }: Settings) =>
  flatShipping > 0
    ? freeShippingOver > 0
      ? `Delivery ${inr(flatShipping)}, free on orders over ${inr(freeShippingOver)}`
      : `Delivery ${inr(flatShipping)} on every order`
    : "Free delivery on every order";

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  try {
    const product = await getProduct((await params).slug);
    return product ? { title: product.name } : {};
  } catch (e) {
    unstable_rethrow(e);
    return {};
  }
}

/**
 * Spec §7.1 product. The chosen variant lives in the URL (`?Size=1 kg&Flavour=Mango`), so every option is a plain
 * link to a real variant and the page works without JavaScript.
 */
export default async function ProductPage({ params, searchParams }: PageProps<"/products/[slug]">) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  let data;
  try {
    // Reviews are extra: the product still shows when they can't be read.
    const [product, settings, reviews] = await Promise.all([getProduct(slug), getSettings(), getReviews(slug).catch(() => null)]);
    const inCategory = product ? (await getProducts({ category: product.category.slug, attrs: {} })).items : [];
    data = { product, settings, reviews, more: inCategory.filter((p) => p.slug !== slug).slice(0, 4) };
  } catch (e) {
    unstable_rethrow(e);
    return <Failure view={failureView(e)} retry={`/products/${encodeURIComponent(slug)}`} />;
  }
  const { product, settings, reviews, more } = data;
  if (!product) notFound();

  const { variants } = product;
  const groups = optionGroups(variants);
  // Only option names count as a selection; the first value of each.
  const selection: Record<string, string> = {};
  for (const { name } of groups) {
    const value = [sp[name] ?? []].flat()[0];
    if (value) selection[name] = value;
  }
  const variant: Variant | undefined =
    variants.length === 0
      ? undefined
      : Object.keys(selection).length === 0
        ? (variants.find((v) => v.availability !== "OutOfStock") ?? variants[0])
        : resolveVariant(variants, selection);
  const [availability, tone] = AVAILABILITY[variant?.availability ?? "OutOfStock"] ?? AVAILABILITY.OutOfStock;
  const out = !variant || variant.availability === "OutOfStock";
  // The mock-up's rule: a single option with a single value is no choice, so no picker.
  const picker = variant && !(groups.length === 1 && groups[0].values.length < 2) ? groups : [];
  // The quantity before Add to cart, 1 to 99 (`?qty=`; anything else is 1). Option links start again at 1.
  const asked = Number([sp.qty ?? []].flat()[0]);
  const qty = Number.isInteger(asked) && asked >= 1 && asked <= 99 ? asked : 1;
  const href = (options: Record<string, string>, n = 1) =>
    `/products/${encodeURIComponent(product.slug)}?${new URLSearchParams(n > 1 ? { ...options, qty: String(n) } : options)}`;
  const added = [sp.added ?? []].flat()[0] === "1";
  const byline = store.product.byline.flatMap((key) => product.attributes.filter((a) => a.key === key));

  return (
    <>
      <PageEnter className="wrap stack wide">
        <p className="small">
          <Link className="crumb" href={categoryHref(product.category.slug)}>
            <ArrowLeft className="ico" aria-hidden="true" />
            {product.category.name}
          </Link>
        </p>

        <div className="pdp">
          <Tint colour={tintFor(variant?.options)} className="gallery">
            <ProductImage image={product.images[0]} name={product.name} />
          </Tint>
          <div className="stack">
            <div className="stack tight">
              <h1 className="page-t">{product.name}</h1>
              {reviews && reviews.count > 0 && (
                <p className="small">
                  <a className="inline" href="#reviews">
                    <Stars rating={reviews.average} label={`Average rating ${reviews.average} out of 5`} /> {reviews.average} ({reviews.count})
                  </a>
                </p>
              )}
              {byline.length > 0 && (
                <p className="muted">
                  {byline.map((a, i) => {
                    const value = String(a.value ?? "");
                    const mark = markFor(a.key, a.value);
                    return (
                      <Fragment key={a.key}>
                        {i > 0 && ", "}
                        {mark ? <Mark kind={mark}>{value}</Mark> : value}
                      </Fragment>
                    );
                  })}
                </p>
              )}
            </div>
            {variant && (
              <div className="stack tight">
                <p style={{ fontSize: "1.625rem" }}>
                  <Price price={variant.price} compareAtPrice={variant.compareAtPrice} count />
                </p>
                <p className="small muted">Price includes GST</p>
              </div>
            )}
            {variant &&
              picker.map(({ name, values }) => (
                <div key={name} className="stack tight">
                  <span className="lbl">
                    {name}: {variant.options[name] ?? ""}
                  </span>
                  <div className="opts">
                    {values.map((value) => {
                      const want = { ...variant.options, [name]: value };
                      const match = exact(variants, want);
                      return (
                        <Link
                          key={value}
                          className={!match || match.availability === "OutOfStock" ? "opt na" : "opt"}
                          // Always a real variant: a combination that doesn't exist falls back to one with this value.
                          href={href(resolveVariant(variants, want, name).options)}
                          scroll={false}
                          aria-current={variant.options[name] === value ? "true" : undefined}
                        >
                          {name === store.tintOption && <i className="sw" style={{ "--c": tintFor({ [name]: value }) } as CSSProperties} />}
                          {value}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            <p>
              <span className={`dot ${tone}`}>{availability}</span>
            </p>
            {/* Sticks to the bottom of a phone's screen until the shopper scrolls to it (CSS only). */}
            <CartForm action={addToCartAction} className="buy">
              <QtyLinks qty={qty} href={(n) => href(variant?.options ?? {}, n)} />
              <input type="hidden" name="slug" value={product.slug} />
              <input type="hidden" name="qty" value={qty} />
              {variant && <input type="hidden" name="variantId" value={variant.id} />}
              {/* The variant's options, so Add to cart comes back to it (actions.ts reads the "o:" prefix). */}
              {variant && Object.entries(variant.options).map(([k, v]) => <input key={k} type="hidden" name={`o:${k}`} value={v} />)}
              {out ? (
                <button className="btn" type="button" disabled>
                  Out of stock
                </button>
              ) : (
                <SubmitButton pendingLabel="Adding…">Add to cart</SubmitButton>
              )}
            </CartForm>
            <ul className="terms">
              <li>
                <Truck className="ico" aria-hidden="true" />
                <span>{deliveryTerms(settings)}</span>
              </li>
              {settings.paymentMethods.includes("COD") && (
                <li>
                  <Banknote className="ico" aria-hidden="true" />
                  <span>Cash on delivery available</span>
                </li>
              )}
              {settings.gstin && (
                <li>
                  <FileCheck2 className="ico" aria-hidden="true" />
                  <span>GST invoice with every order</span>
                </li>
              )}
            </ul>
          </div>
        </div>

        <section className="pdp" style={{ paddingTop: 24, borderTop: "1px solid var(--line)" }}>
          <div className="stack">
            <h2>About this product</h2>
            {/* The API sanitises descriptions when they are saved (DescriptionSanitizer). */}
            <div className="prose" dangerouslySetInnerHTML={{ __html: product.description }} />
          </div>
          <LabelPanel attributes={product.attributes} foot={store.product.labelFoot} />
        </section>

        {reviews && (
          <section className="stack" aria-labelledby="reviews" style={{ paddingTop: 24, borderTop: "1px solid var(--line)" }}>
            <h2 id="reviews">Reviews</h2>
            {reviews.count === 0 ? (
              <p className="muted">No reviews yet. Buyers can rate this product from their order page once it is delivered.</p>
            ) : (
              <ul className="reviews">
                {reviews.items.map((r) => (
                  <li key={r.id} className="stack tight">
                    <Stars rating={r.rating} label={`Rated ${r.rating} out of 5`} />
                    <p className="small muted">
                      {r.name}, {shortDate(r.createdAt)}
                    </p>
                    {r.body && <p>{r.body}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {more.length > 0 && (
          <section className="stack wide" aria-labelledby="more">
            <div className="section-head">
              <h2 id="more">More in {product.category.name}</h2>
            </div>
            <div className="grid four">
              {more.map((p) => (
                <ProductCard key={p.id} item={p} />
              ))}
            </div>
          </section>
        )}
      </PageEnter>
      {/* Outside the page blocks: it is fixed to the screen, not one of the blocks that fade in. */}
      {added && <AddedNotice />}
    </>
  );
}
