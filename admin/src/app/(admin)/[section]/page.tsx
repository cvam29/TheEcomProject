import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { NAV } from "../nav";

// Placeholder for screens later modules add; a real page at e.g. (admin)/products wins over this route.
async function Content({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  const item = NAV.find((i) => i.href === `/${section}`);
  if (!item) notFound();
  await requirePermission(item.perms);
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">{item.label}</h1>
      <p className="text-muted-foreground">Coming in a later module.</p>
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function Placeholder(props: PageProps<"/[section]">) {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <Content {...props} />
    </Suspense>
  );
}
