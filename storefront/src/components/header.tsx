import Link from "next/link";
import { Menu } from "lucide-react";
import type { Category } from "@/lib/catalog";
import { inr } from "@/lib/money";
import { store } from "@/content/store";
import { CountTo } from "./motion/count-to";

export const categoryHref = (slug: string) => `/products?category=${encodeURIComponent(slug)}`;

/**
 * The announcement strip, wordmark, category nav (a native <details> Menu on a phone), unified search (a GET form),
 * Sign in / Account, and Cart pill with live count. Everything works without JavaScript.
 */
export function Header({
  name,
  categories,
  flatShipping,
  freeShippingOver,
  count,
  signedIn,
}: {
  name: string;
  categories: Category[];
  flatShipping: number;
  freeShippingOver: number;
  count: number;
  signedIn: boolean;
}) {
  return (
    <header>
      {/* Same condition as the home page's delivery fact: with flat shipping 0 delivery is always free. */}
      {flatShipping > 0 && freeShippingOver > 0 && (
        <div className="strip">
          <div className="wrap">
            <span className="strip-dot" aria-hidden="true" />
            <span>Free delivery on orders over {inr(freeShippingOver)}</span>
          </div>
        </div>
      )}
      <div className="top">
        <div className="wrap">
          <details className="menu">
            <summary>
              <Menu className="ico" aria-hidden="true" />
              Menu
            </summary>
            <nav aria-label="Categories">
              <Link href="/products">{store.words.all}</Link>
              {categories.map((c) => [
                <Link key={c.slug} href={categoryHref(c.slug)}>
                  {c.name}
                </Link>,
                ...c.children.map((k) => (
                  <Link key={k.slug} className="sub" href={categoryHref(k.slug)}>
                    {k.name}
                  </Link>
                )),
              ])}
            </nav>
          </details>
          <Link className="logo" href="/">
            {name}
          </Link>
          <nav className="nav" aria-label="Categories">
            {categories.map((c) => (
              <Link key={c.slug} href={categoryHref(c.slug)}>
                {c.name}
              </Link>
            ))}
          </nav>
          <form className="search" role="search" method="get" action="/products">
            <input name="q" type="search" placeholder={store.words.search} aria-label={store.words.search} />
            <button className="btn sm">Search</button>
          </form>
          <Link className="t" href={signedIn ? "/account" : "/login"}>
            {signedIn ? "Account" : "Sign in"}
          </Link>
          <Link className="t cart-link" href="/cart">
            Cart
            <span className="count" aria-label={count === 1 ? "1 item" : `${count} items`}>
              <CountTo value={count} />
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
}
