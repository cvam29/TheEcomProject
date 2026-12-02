import type { Metadata } from "next";
import Link from "next/link";
import { PageEnter } from "@/components/motion/page-enter";
import { ResetForm } from "@/components/reset-form";
import { resetAction } from "./actions";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

/**
 * Spec §7.1: the reset email's link, `/account/reset?email=&code=` (Email__CustomerResetUrl). Needs no session. The
 * code can only be checked by using it, so a bad one is explained after Save password; a link missing either part
 * is explained straight away.
 */
export default async function ResetPage({ searchParams }: PageProps<"/account/reset">) {
  const { email, code } = await searchParams;
  return (
    <PageEnter className="wrap">
      <div className="narrow stack">
        {typeof email === "string" && email && typeof code === "string" && code ? (
          <>
            <h1 className="page-t">Choose a new password</h1>
            <p className="muted">For {email}</p>
            <div className="panel stack">
              <ResetForm action={resetAction} email={email} code={code} />
            </div>
          </>
        ) : (
          <>
            <h1 className="page-t">That link didn&apos;t work</h1>
            <div className="panel stack">
              <p>Part of it is missing. Open the link in the email again, or ask for a new one</p>
              <p>
                <Link className="btn" href="/account/forgot">
                  Get a new link
                </Link>
              </p>
            </div>
          </>
        )}
      </div>
    </PageEnter>
  );
}
