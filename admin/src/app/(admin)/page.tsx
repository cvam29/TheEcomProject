import { redirect } from "next/navigation";
import { can, getMe } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import { brand } from "@/brand";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { firstSection } from "./nav";

const Empty = ({ children }: { children: string }) => <p className="py-3 text-center text-ink-muted">{children}</p>;

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function Dashboard() {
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
  // The cards' figures arrive with orders and products (later modules); until then each says so.
  return (
    <div className="grid gap-6">
      <PageHeader title="Dashboard" description={`How ${name} is doing`} />
      <div className="grid items-start gap-6 lg:grid-cols-[1.7fr_1fr]">
        <Card title="Sales">
          <Empty>Revenue and order counts show here once the store takes orders.</Empty>
        </Card>
        <Card title="Low stock">
          <Empty>Variants running low show here once products are added.</Empty>
        </Card>
      </div>
      <Card title="Latest orders">
        <Empty>The newest orders show here.</Empty>
      </Card>
    </div>
  );
}
