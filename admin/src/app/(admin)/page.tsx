import { Suspense } from "react";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { can, getMe } from "@/lib/auth";
import { firstSection } from "./nav";

async function Content() {
  // The Dashboard needs orders.view; anyone else goes to their first section, or is told they have none.
  const me = await getMe();
  if (!can(me, "orders.view")) {
    const section = firstSection(me.permissions);
    if (section) redirect(section.href);
    return <p>Your account has no sections yet. Ask the store owner to give your role permissions.</p>;
  }
  const { data, error } = await api().GET("/store/settings");
  if (!data) throw new Error(`Could not load store settings: ${JSON.stringify(error)}`);
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="text-muted-foreground">{data.name}</p>
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function Dashboard() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <Content />
    </Suspense>
  );
}
