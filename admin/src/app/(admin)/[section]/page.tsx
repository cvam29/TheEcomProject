import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { NAV } from "../nav";

// Placeholder for screens later modules add; a real page at e.g. (admin)/products wins over this route.
// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function Placeholder({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  const item = NAV.find((i) => i.href === `/${section}`);
  if (!item) notFound();
  await requirePermission(item.perms);
  return (
    <div className="grid gap-6">
      <PageHeader title={item.label} />
      <Card>
        <p className="py-3 text-center text-ink-muted">{item.label} arrives in a later update.</p>
      </Card>
    </div>
  );
}
