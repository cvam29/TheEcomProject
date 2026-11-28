import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { brand } from "@/brand";
import { can, fetchMe } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import { logout } from "../login/actions";
import { NAV } from "./nav";
import { NavLinks } from "./nav-links";

// Signed-in shell: navy sidebar from 1024px up, a top bar with a native <details> menu below (works without JS).
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col bg-canvas text-ink lg:flex-row">
      <aside className="hidden w-60 shrink-0 bg-panel text-panel-ink lg:block">
        <div className="sticky top-0 flex h-dvh flex-col overflow-y-auto">
          <Suspense fallback={null}>
            <Sidebar />
          </Suspense>
        </div>
      </aside>
      <header className="relative z-10 h-14 bg-panel text-panel-ink lg:hidden">
        <Suspense fallback={null}>
          <TopBar />
        </Suspense>
      </header>
      <main className="min-w-0 flex-1 p-4 lg:p-8">
        <div className="mx-auto max-w-[1120px]">{children}</div>
      </main>
    </div>
  );
}

/** Store name, the nav items this user may see, and their email. Not getMe(): its 403 redirect would loop on /403. */
async function shellData() {
  const [{ me, status }, settings] = await Promise.all([fetchMe(), getSettings()]);
  if (!me && status !== 403) redirect("/login");
  const items = me ? NAV.filter((i) => can(me, i.perms)).map(({ href, label }) => ({ href, label })) : [];
  return { name: settings?.name ?? brand.appName, items, email: me?.email };
}

async function Sidebar() {
  const { name, items, email } = await shellData();
  return (
    <>
      <div className="px-5 pt-6 pb-6">
        {brand.logo && (
          // eslint-disable-next-line @next/next/no-img-element -- any format (SVG too), sized by height
          <img src={brand.logo} alt="" className="mb-3 h-10 w-auto" />
        )}
        <p className="text-2xl leading-tight font-extrabold font-stretch-condensed break-words">{name}</p>
      </div>
      <NavLinks items={items} />
      <User email={email} />
    </>
  );
}

async function TopBar() {
  const { name, items, email } = await shellData();
  return (
    <div className="flex h-full items-center justify-between gap-4 pl-4 pr-2">
      <div className="flex min-w-0 items-center gap-2">
        {brand.logo && (
          // eslint-disable-next-line @next/next/no-img-element -- any format (SVG too), sized by height
          <img src={brand.logo} alt="" className="h-7 w-auto" />
        )}
        <p className="truncate text-xl font-extrabold font-stretch-condensed">{name}</p>
      </div>
      <details className="group">
        <summary className="flex h-10 cursor-pointer list-none items-center gap-1 rounded-lg px-3 font-medium [&::-webkit-details-marker]:hidden">
          Menu
          <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="absolute inset-x-0 top-full bg-panel pb-2">
          <NavLinks items={items} />
          <User email={email} />
        </div>
      </details>
    </div>
  );
}

function User({ email }: { email?: string }) {
  return (
    <div className="mt-auto space-y-1 px-5 py-5">
      {email && (
        <p className="truncate text-sm text-panel-ink/75" title={email}>
          {email}
        </p>
      )}
      <form action={logout}>
        <button type="submit" className="rounded-sm text-sm font-medium underline-offset-4 hover:underline">
          Log out
        </button>
      </form>
    </div>
  );
}
