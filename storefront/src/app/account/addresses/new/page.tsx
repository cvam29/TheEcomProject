import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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
      <div className="stack" style={{ maxWidth: 580, margin: "0 auto" }}>
        <p className="small">
          <Link className="crumb" href="/account/addresses">
            <ArrowLeft className="ico" aria-hidden="true" />
            Addresses
          </Link>
        </p>
        <h1 className="page-t">Add an address</h1>
        <div className="panel">
          <AddressForm action={saveAddressAction} states={states} values={{}} next={typeof next === "string" && next ? safeNext(next) : undefined} />
        </div>
      </div>
    </PageEnter>
  );
}
