import Link from "next/link";
import { fetchMe } from "@/lib/auth";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { firstSection } from "../nav";

// Back to the first section the user can open; "/" shows the no-sections message if there is none.
// fetchMe, not getMe(): getMe sends non-staff to /403, which would loop here.
// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function Forbidden() {
  const { me } = await fetchMe();
  const section = me && firstSection(me.permissions);
  return (
    <div className="grid justify-items-start gap-6">
      <PageHeader title="No access" description="Your role doesn't include permission for this page." />
      <Link href={section?.href ?? "/"} className={buttonVariants({ variant: "secondary" })}>
        Back to {section?.label ?? "the admin"}
      </Link>
    </div>
  );
}
