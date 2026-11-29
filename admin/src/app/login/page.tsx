import type { Metadata } from "next";
import { brand } from "@/brand";
import { getSettings, type StoreSettings as Settings } from "@/lib/store";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return { title: s ? `Log in to ${s.name} admin` : "Log in" };
}

const PAYMENT: Record<string, string> = { COD: "cash on delivery", BankTransfer: "bank transfer" };
const and = new Intl.ListFormat("en", { type: "conjunction" });

function Panel({ s }: { s: Settings | null }) {
  return (
    <section className="flex flex-col justify-between gap-6 bg-panel px-4 py-5 text-panel-ink sm:px-8 lg:min-h-dvh lg:p-12">
      <p className={s ? "hidden lg:block" : undefined}>{brand.appName}</p>
      {s && (
        <div>
          {brand.logo && (
            // eslint-disable-next-line @next/next/no-img-element -- any format (SVG too), sized by height
            <img src={brand.logo} alt="" className="mb-4 h-10 w-auto lg:mb-0 lg:h-14" />
          )}
          <p className="text-[2.75rem] leading-[0.95] font-semibold tracking-[-0.01em] font-stretch-condensed break-words hyphens-auto lg:text-[4.5rem]">
            {s.name}
          </p>
          <p className="mt-5 hidden max-w-[30ch] text-[15px] leading-6 opacity-80 lg:block">
            Prices in {s.currency}.
            {s.paymentMethods.length > 0 &&
              ` Accepts ${and.format(s.paymentMethods.map((m) => PAYMENT[m] ?? m))}.`}
          </p>
        </div>
      )}
    </section>
  );
}

// Render the whole page per request, store details included, so they are in the first HTML (no JS needed).
// `instant = false` opts this route out of the static-shell requirement that would force them behind <Suspense>.
export const instant = false;

export default async function LoginPage() {
  const s = await getSettings();
  return (
    <main className="grid flex-1 grid-rows-[auto_1fr] bg-canvas text-ink lg:grid-cols-[2fr_3fr] lg:grid-rows-none">
      <Panel s={s} />
      <div className="flex items-start px-4 py-10 sm:px-8 lg:items-center lg:justify-center lg:p-6">
        <div className="w-full max-w-[360px]">
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">
            {s ? `Log in to ${s.name}` : "Log in"}
          </h1>
          <LoginForm />
          <p className="mt-4 text-[13px] text-ink-muted">Forgot your password? Ask a store owner to reset it.</p>
        </div>
      </div>
    </main>
  );
}
