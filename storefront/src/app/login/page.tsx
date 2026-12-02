import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { PageEnter } from "@/components/motion/page-enter";
import { Notice } from "@/components/notice";
import { getSession, safeNext } from "@/lib/session";
import { signInAction } from "./actions";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

/** Spec §7.1 sign-in. `next` is where to go after (followed only when it is a path on this site); signed in already, it goes straight there. */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, reset } = await searchParams;
  const to = typeof next === "string" ? next : null;
  if (await getSession()) redirect(safeNext(to));
  const register = to ? `/register?next=${encodeURIComponent(to)}` : "/register";
  return (
    <PageEnter className="wrap">
      <div className="narrow stack">
        <h1 className="page-t">Sign in</h1>
        {/* After a reset whose automatic sign-in failed (reset/actions.ts). */}
        {reset === "1" && <Notice>Your password is changed. Sign in with it</Notice>}
        <div className="panel stack">
          <AuthForm action={signInAction} next={to} submit="Sign in" pendingLabel="Signing in…" />
          <div className="stack tight" style={{ paddingTop: 4, borderTop: "1px solid var(--line)" }}>
            <p>
              <Link href="/account/forgot">Forgot your password?</Link>
            </p>
            <p>
              New here? <Link href={register}>Create an account</Link>
            </p>
            <p className="small muted">Items in your cart stay in it when you sign in</p>
          </div>
        </div>
      </div>
    </PageEnter>
  );
}
