import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { api } from "@/lib/api";
import type { components } from "@/lib/schema";
import { LoginForm } from "./login-form";

type Settings = components["schemas"]["StoreSettingsDto"];

/** The store this admin belongs to, or null if the API can't say (the form still works). */
const getSettings = cache(async (): Promise<Settings | null> => {
  await connection();
  try {
    return (await api().GET("/store/settings")).data ?? null;
  } catch {
    return null;
  }
});

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return { title: s ? `Log in to ${s.name} admin` : "Log in" };
}

const PAYMENT: Record<string, string> = { COD: "cash on delivery", BankTransfer: "bank transfer" };
const and = new Intl.ListFormat("en", { type: "conjunction" });

function Panel({ s }: { s: Settings | null }) {
  return (
    <section className="flex flex-col justify-between gap-6 bg-panel px-4 py-5 text-canvas sm:px-8 lg:min-h-dvh lg:p-12">
      <p className={s ? "hidden lg:block" : undefined}>Ecom Admin</p>
      {s && (
        <div className="lg:space-y-6">
          <p className="text-[2.25rem] leading-none font-extrabold font-stretch-condensed break-words hyphens-auto lg:text-[clamp(3.5rem,6vw,6rem)] lg:leading-[0.95]">
            {s.name}
          </p>
          <p className="hidden max-w-xs lg:block">
            Prices in {s.currency}.
            {s.paymentMethods.length > 0 &&
              ` Accepts ${and.format(s.paymentMethods.map((m) => PAYMENT[m] ?? m))}.`}
          </p>
        </div>
      )}
    </section>
  );
}

async function StorePanel() {
  return <Panel s={await getSettings()} />;
}

async function Heading() {
  const s = await getSettings();
  return <>{s ? `Log in to ${s.name}` : "Log in"}</>;
}

// Store details stream in; the form itself is static, so it renders (and submits) before anything else loads.
export default function LoginPage() {
  return (
    <main className="grid flex-1 grid-rows-[auto_1fr] bg-canvas text-ink lg:grid-cols-[2fr_3fr] lg:grid-rows-none">
      <Suspense fallback={<Panel s={null} />}>
        <StorePanel />
      </Suspense>
      <div className="flex items-start px-4 py-10 sm:px-8 lg:items-center lg:px-16 xl:px-24">
        <div className="w-full max-w-[360px]">
          <h1 className="text-[1.75rem] leading-tight font-bold">
            <Suspense fallback="Log in">
              <Heading />
            </Suspense>
          </h1>
          <LoginForm />
          <p className="mt-6 text-sm text-ink-muted">Forgot your password? Ask a store owner to reset it.</p>
        </div>
      </div>
    </main>
  );
}
