import type { Metadata } from "next";
import Link from "next/link";
import { AddressForm } from "@/components/address-form";
import { PageEnter } from "@/components/motion/page-enter";
import { getStates } from "@/lib/catalog";
import { safeNext } from "@/lib/session";
import { saveAddressAction } from "../actions";

export const metadata: Metadata = { title: "Add an address", robots: { index: false } };

/** A new saved address. `next` (the checkout's "Add a new address") is where saving goes back to. */
export default async function NewAddressPage({ searchParams }: PageProps<"/account/addresses/new">) {
  const { next } = await searchParams;
  const states = await getStates().catch(() => []);
  return (
    <PageEnter className="wrap">
      <div className="stack" style={{ maxWidth: 560 }}>
        <p className="small">
          <Link href="/account/addresses">Addresses</Link>
        </p>
        <h1 className="page-t">Add an address</h1>
        <AddressForm action={saveAddressAction} states={states} values={{}} next={typeof next === "string" && next ? safeNext(next) : undefined} />
      </div>
    </PageEnter>
  );
}
