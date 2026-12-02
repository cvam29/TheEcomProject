import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AddressForm } from "@/components/address-form";
import { Failure } from "@/components/failure";
import { PageEnter } from "@/components/motion/page-enter";
import { getAddresses } from "@/lib/account";
import { ApiError, failureView } from "@/lib/api";
import { getStates } from "@/lib/catalog";
import { saveAddressAction } from "../actions";

export const metadata: Metadata = { title: "Edit address", robots: { index: false } };

/** Edit a saved address (the API has no single-address GET, so it is found in the list). Another customer's id is not found. */
export default async function EditAddressPage({ params }: PageProps<"/account/addresses/[id]">) {
  const { id } = await params;
  let data;
  try {
    const [addresses, states] = await Promise.all([getAddresses(), getStates()]);
    data = { address: addresses.find((a) => a.id === id), states };
  } catch (e) {
    unstable_rethrow(e);
    const retry = `/account/addresses/${encodeURIComponent(id)}`;
    if (e instanceof ApiError && e.status === 401) redirect(`/login?next=${encodeURIComponent(retry)}`); // a session the API no longer takes
    return <Failure view={failureView(e)} retry={retry} />;
  }
  const { address: a, states } = data;
  if (!a) notFound();
  return (
    <PageEnter className="wrap">
      <div className="stack" style={{ maxWidth: 580, margin: "0 auto" }}>
        <p className="small">
          <Link className="crumb" href="/account/addresses">
            <ArrowLeft className="ico" aria-hidden="true" />
            Addresses
          </Link>
        </p>
        <h1 className="page-t">Edit address</h1>
        <div className="panel">
          <AddressForm
            action={saveAddressAction}
            states={states}
            id={a.id}
            values={{ label: a.label, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? "", city: a.city, pincode: a.pincode, stateCode: a.stateCode }}
          />
        </div>
      </div>
    </PageEnter>
  );
}
