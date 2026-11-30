import Link from "next/link";
import { signOutAction } from "@/app/login/actions";

/** The account pages' top: the heading, Sign out (a plain form, so it works without JavaScript), the email and the two tabs. */
export function AccountHead({ email, tab }: { email: string; tab: "orders" | "addresses" }) {
  return (
    <div className="stack">
      <div className="spread">
        <h1 className="page-t">Your account</h1>
        <form action={signOutAction}>
          <button className="linkbtn">Sign out</button>
        </form>
      </div>
      <p className="muted">{email}</p>
      <nav className="tabs" aria-label="Account">
        <Link href="/account" aria-current={tab === "orders" ? "page" : undefined}>
          Orders
        </Link>
        <Link href="/account/addresses" aria-current={tab === "addresses" ? "page" : undefined}>
          Addresses
        </Link>
      </nav>
    </div>
  );
}
