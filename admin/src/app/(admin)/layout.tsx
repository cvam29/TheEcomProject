import { Suspense } from "react";
import Link from "next/link";
import { can, getMe } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { logout } from "../login/actions";
import { NAV } from "./nav";

export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1">
      <aside className="w-56 shrink-0 border-r p-4">
        <p className="mb-4 font-semibold">Ecom Admin</p>
        <Suspense fallback={null}>
          <Sidebar />
        </Suspense>
      </aside>
      <main className="flex-1 p-8">
        {children}
      </main>
    </div>
  );
}

async function Sidebar() {
  const me = await getMe();
  return (
    <div className="space-y-6">
      <nav className="flex flex-col gap-1 text-sm">
        {NAV.filter((i) => can(me, i.perms)).map((i) => (
          <Link key={i.href} href={i.href} className="rounded px-2 py-1 hover:bg-muted">
            {i.label}
          </Link>
        ))}
      </nav>
      <div className="space-y-2 text-xs text-muted-foreground">
        <p>{me.email}</p>
        <form action={logout}>
          <Button type="submit" variant="outline" size="sm">
            Log out
          </Button>
        </form>
      </div>
    </div>
  );
}
