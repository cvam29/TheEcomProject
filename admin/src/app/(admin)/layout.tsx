import { redirect } from "next/navigation";
import { ChevronDown, LogOut } from "lucide-react";
import { brand } from "@/brand";
import { can, fetchMe } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import { logout } from "../login/actions";
import { NAV, NAV_GROUPS } from "./nav";
import { NavLinks, Rail, type NavGroup } from "./nav-links";

// Signed-in shell ("quiet chrome", spec 7.3): a pale rail with a hairline edge from 1024px up,
// a top bar with a native <details> menu below.
// No <Suspense> here or in the pages below, and `instant = false` (as on /login) so Cache Components doesn't ask for a
// static shell: the shell and page are in the first HTML and show with JavaScript off. Content streamed behind a
// boundary would stay hidden there, because React's inline script is what puts it in place.
export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col bg-canvas text-ink lg:flex-row">
      <aside className="hidden w-[248px] shrink-0 border-r border-line bg-rail lg:block">
        {/* 247px: the aside's 248px less its hairline. */}
        <Rail>
          <Sidebar />
        </Rail>
      </aside>
      <header className="relative z-10 h-14 border-b border-line bg-rail lg:hidden">
        <TopBar />
      </header>
      <main className="min-w-0 flex-1 p-4 lg:p-8">
        <div className="mx-auto max-w-[1120px]">{children}</div>
      </main>
    </div>
  );
}

/** First letters of the first two words, upper-cased ("Demo Store" -> "DS"). */
const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

/** Store name, the grouped nav items this user may see, and the user. Not getMe(): its 403 redirect would loop on /403. */
async function shellData() {
  const [{ me, status }, settings] = await Promise.all([fetchMe(), getSettings()]);
  if (!me && status !== 403) redirect("/login");
  const groups: NavGroup[] = NAV_GROUPS.map((g) => ({
    label: g.label,
    items: NAV.filter((i) => g.hrefs.includes(i.href) && me && can(me, i.perms))
      .sort((a, b) => g.hrefs.indexOf(a.href) - g.hrefs.indexOf(b.href))
      // Icons cross to the client component as rendered elements, not as component functions.
      .map(({ href, label, icon: Icon }) => ({ href, label, icon: <Icon size={16} strokeWidth={1.5} aria-hidden /> })),
  })).filter((g) => g.items.length > 0);
  return { name: settings?.name ?? brand.appName, groups, me };
}

function Store({ name }: { name: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {brand.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- any format (SVG too), sized by height
        <img src={brand.logo} alt="" className="h-7 w-auto shrink-0" />
      ) : (
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-lg bg-panel text-xs font-semibold tracking-wide text-panel-ink font-stretch-condensed">
          {initials(name)}
        </span>
      )}
      <p className="truncate text-[15px] font-semibold">{name}</p>
    </div>
  );
}

async function Sidebar() {
  const { name, groups, me } = await shellData();
  return (
    <>
      <div className="px-2 pt-2 pb-4">
        <Store name={name} />
      </div>
      <NavLinks groups={groups} />
      <Account me={me} />
    </>
  );
}

async function TopBar() {
  const { name, groups, me } = await shellData();
  return (
    <div className="flex h-full items-center justify-between gap-4 pl-4 pr-2">
      <Store name={name} />
      <details className="group">
        <summary className="flex h-10 cursor-pointer list-none items-center gap-1 rounded-lg px-3 font-medium hover:bg-hover [&::-webkit-details-marker]:hidden">
          Menu
          <ChevronDown aria-hidden size={16} strokeWidth={1.5} className="transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="absolute inset-x-0 top-full flex max-h-[calc(100dvh-3.5rem)] flex-col border-b border-line bg-rail p-3 pt-2">
          <NavLinks groups={groups} />
          <Account me={me} />
        </div>
      </details>
    </div>
  );
}

/** Who is signed in, and the log-out button. No pop-up menu. Non-staff (the 403 page) get only the button. */
function Account({ me }: { me?: { fullName: string; email: string } }) {
  return (
    <div className="mt-2 flex items-center gap-1 border-t border-line pt-2">
      <div className="flex min-w-0 flex-1 items-center gap-2.5 p-2">
        {me && (
          <>
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-mark-tint text-[11px] font-semibold text-panel">
              {initials(me.fullName || me.email)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{me.fullName}</p>
              <p className="truncate text-xs text-ink-muted" title={me.email}>
                {me.email}
              </p>
            </div>
          </>
        )}
      </div>
      <form action={logout}>
        <button
          type="submit"
          aria-label="Log out"
          title="Log out"
          className="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-hover hover:text-ink motion-reduce:transition-none"
        >
          <LogOut aria-hidden size={16} strokeWidth={1.5} />
        </button>
      </form>
    </div>
  );
}
