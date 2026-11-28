import { Suspense } from "react";
import Link from "next/link";
import { fetchMe } from "@/lib/auth";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { firstSection } from "../nav";

// Back to the first section the user can open; "/" shows the no-sections message if there is none.
// fetchMe, not getMe(): getMe sends non-staff to /403, which would loop here.
async function BackLink() {
  const { me } = await fetchMe();
  const section = me && firstSection(me.permissions);
  return (
    <Link href={section?.href ?? "/"} className={buttonVariants({ variant: "secondary" })}>
      Back to {section?.label ?? "the admin"}
    </Link>
  );
}

export default function Forbidden() {
  return (
    <div className="space-y-6">
      <PageHeader title="No access" description="Your role doesn't include permission for this page." />
      <Suspense fallback={null}>
        <BackLink />
      </Suspense>
    </div>
  );
}
