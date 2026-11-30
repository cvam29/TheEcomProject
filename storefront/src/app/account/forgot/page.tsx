import type { Metadata } from "next";
import Link from "next/link";
import { EmailForm } from "@/components/email-form";
import { PageEnter } from "@/components/motion/page-enter";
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
            <p>If that address has an account, a reset link is on its way</p>
          </>
        ) : (
          <>
            <h1 className="page-t">Forgot your password?</h1>
            <EmailForm action={forgotAction} submit="Email me a reset link" pendingLabel="Sending…" />
          </>
        )}
        <p>
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </PageEnter>
  );
}
