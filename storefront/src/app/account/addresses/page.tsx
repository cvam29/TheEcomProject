import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { redirect, unstable_rethrow } from "next/navigation";
import { AccountHead } from "@/components/account-head";
import { CartForm } from "@/components/cart-form";
import { Failure } from "@/components/failure";
import { PageEnter } from "@/components/motion/page-enter";
import { SubmitButton } from "@/components/submit-button";
import { addressLines, getAddresses, getEmail } from "@/lib/account";
import { ApiError, failureView } from "@/lib/api";
import { getStates } from "@/lib/catalog";
import { deleteAddressAction, makeDefaultAction } from "./actions";

export const metadata: Metadata = { title: "Your addresses", robots: { index: false } };

/** Spec §7.1 saved addresses, default first: edit, make default, delete, add. Every button is a form, so no JavaScript is needed. */
export default async function AddressesPage() {
  let data;
  try {
    const [email, addresses, states] = await Promise.all([getEmail(), getAddresses(), getStates()]);
    data = { email, addresses, states };
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ApiError && e.status === 401)) return <Failure view={failureView(e)} retry="/account/addresses" />;
    data = { email: null, addresses: [], states: [] };
  }
  const { email, addresses, states } = data;
  if (email === null) redirect("/login?next=%2Faccount%2Faddresses"); // a session the API no longer takes

  return (
    <PageEnter className="wrap stack">
      <AccountHead email={email} tab="addresses" />
      {addresses.length === 0 ? (
        <p className="muted">No saved addresses yet</p>
      ) : (
        <div className="addr">
          {addresses.map((a) => (
            <div key={a.id} className="panel stack tight">
              <b>
                {a.label || "Address"}
                {a.isDefault && " (default)"}
              </b>
              <p>
                {addressLines(a, states).map((line, i) => (
                  <Fragment key={i}>
                    {i > 0 && <br />}
                    {line}
                  </Fragment>
                ))}
              </p>
              <div className="row small">
                <Link href={`/account/addresses/${a.id}`}>Edit</Link>
                {!a.isDefault && (
                  <CartForm action={makeDefaultAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton className="linkbtn" pendingLabel="Saving…">
                      Make default
                    </SubmitButton>
                  </CartForm>
                )}
                <CartForm action={deleteAddressAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <SubmitButton className="linkbtn" pendingLabel="Deleting…">
                    Delete
                  </SubmitButton>
                </CartForm>
              </div>
            </div>
          ))}
        </div>
      )}
      <p>
        <Link className="btn ghost" href="/account/addresses/new">
          Add an address
        </Link>
      </p>
    </PageEnter>
  );
}
