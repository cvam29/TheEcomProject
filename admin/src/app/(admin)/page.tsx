import { Suspense } from "react";
import { redirect } from "next/navigation";
import { can, getMe } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import { brand } from "@/brand";
import { PageHeader } from "@/components/ui/page-header";
import { firstSection } from "./nav";

async function Content() {
  // The Dashboard needs orders.view; anyone else goes to their first section, or is told they have none.
  const me = await getMe();
  if (!can(me, "orders.view")) {
    const section = firstSection(me.permissions);
    if (section) redirect(section.href);
    return (
      <PageHeader
        title="Waiting for access"
        description="Your account has no sections yet. Ask the store owner to give your role permissions."
      />
    );
  }
  const name = (await getSettings())?.name ?? brand.appName;
  return <PageHeader title="Dashboard" description={`Orders and sales for ${name} arrive in a later update.`} />;
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function Dashboard() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
