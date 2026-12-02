import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { PageEnter } from "@/components/motion/page-enter";
import { getSession, safeNext } from "@/lib/session";
import { registerAction } from "./actions";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

/** Spec §7.1 register: email and a password (the rules shown under it). Creating the account signs the customer in. */
export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const { next } = await searchParams;
  const to = typeof next === "string" ? next : null;
  if (await getSession()) redirect(safeNext(to));
  return (
    <PageEnter className="wrap">
      <div className="narrow stack">
        <h1 className="page-t">Create an account</h1>
        <div className="panel stack">
          <AuthForm action={registerAction} next={to} submit="Create account" pendingLabel="Creating account…" newPassword />
          <p style={{ paddingTop: 4, borderTop: "1px solid var(--line)" }}>
            Already have one? <Link href={to ? `/login?next=${encodeURIComponent(to)}` : "/login"}>Sign in</Link>
          </p>
        </div>
      </div>
    </PageEnter>
  );
}
