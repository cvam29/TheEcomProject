import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { EmailForm } from "@/components/email-form";
import { Failure } from "@/components/failure";
import { PageEnter } from "@/components/motion/page-enter";
import { confirmEmail } from "@/lib/account";
import { failureView } from "@/lib/api";
import { getSession } from "@/lib/session";
import { resendAction } from "./actions";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PageEnter className="wrap">
      <div className="narrow stack">
        <h1 className="page-t">{title}</h1>
        <div className="panel stack">{children}</div>
      </div>
    </PageEnter>
  );
}

/**
 * Spec §7.1: the Welcome email's link, `/account/confirm?userId=&code=` (Email__CustomerConfirmUrl; an email change
 * adds `changedEmail`). Confirms on the server as the page renders and shows the result, signed in or not. A refused
 * link offers a new one (`?sent=1` once asked).
 */
export default async function ConfirmPage({ searchParams }: PageProps<"/account/confirm">) {
  const sp = await searchParams;
  if (sp.sent === "1")
    return (
      <Page title="Check your email">
        <p>If that address has an account, a new link is on its way</p>
        <p>
          <Link href="/login">Back to sign in</Link>
        </p>
      </Page>
    );

  const userId = one(sp.userId);
  const code = one(sp.code);
  const changedEmail = one(sp.changedEmail);
  let confirmed;
  try {
    confirmed = await confirmEmail(userId, code, changedEmail || undefined);
  } catch (e) {
    unstable_rethrow(e);
    const retry = new URLSearchParams({ userId, code, ...(changedEmail && { changedEmail }) });
    return <Failure view={failureView(e)} retry={`/account/confirm?${retry}`} />;
  }
  if (!confirmed)
    return (
      <Page title="That link didn't work">
        <p>The link may be old or already used. Enter your email and we&apos;ll send a new one</p>
        <EmailForm action={resendAction} submit="Send a new link" pendingLabel="Sending…" />
      </Page>
    );
  return (
    <Page title="Email confirmed">
      <p>Your account is ready</p>
      <p>
        {(await getSession()) ? (
          <Link className="btn" href="/account">
            Go to your account
          </Link>
        ) : (
          <Link className="btn" href="/login">
            Sign in
          </Link>
        )}
      </p>
    </Page>
  );
}
