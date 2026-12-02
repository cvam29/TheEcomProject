import type { Metadata } from "next";
import Link from "next/link";
import { EmailForm } from "@/components/email-form";
import { PageEnter } from "@/components/motion/page-enter";
import { resendAction } from "../confirm/actions";
import { forgotAction } from "./actions";

export const metadata: Metadata = { title: "Forgot your password?", robots: { index: false } };

/** Spec §7.1: ask for a reset link (`?sent=1` once asked). Needs no session. */
export default async function ForgotPage({ searchParams }: PageProps<"/account/forgot">) {
  const { sent } = await searchParams;
  return (
    <PageEnter className="wrap">
      <div className="narrow stack">
        {sent === "1" ? (
          <>
            <h1 className="page-t">Check your email</h1>
            <div className="panel stack">
              <p>If that address has an account, a reset link is on its way</p>
              {/* The API only sends reset links to confirmed addresses, and signing up doesn't ask for one. Shown for every
                  address, so the page still doesn't say which have an account. */}
              <h2>No email?</h2>
              <p className="muted">
                If you never confirmed your address, we can&apos;t send a reset link yet. Get a confirmation link first. Once your address is confirmed, ask for a reset link
                again and it will arrive
              </p>
              <EmailForm action={resendAction} submit="Send a confirmation link" pendingLabel="Sending…" />
            </div>
          </>
        ) : (
          <>
            <h1 className="page-t">Forgot your password?</h1>
            <div className="panel stack">
              <EmailForm action={forgotAction} submit="Email me a reset link" pendingLabel="Sending…" />
            </div>
          </>
        )}
        <p>
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </PageEnter>
  );
}
