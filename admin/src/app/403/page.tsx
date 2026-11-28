import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { api } from "@/lib/api";
import { firstSection } from "../(admin)/nav";

// Back to the first section the user can open; "/" shows the no-sections message if there is none.
// Not getMe(): it sends non-staff to /403, which would loop here.
async function BackLink() {
  await connection();
  const { data } = await api().GET("/admin/me");
  const section = data && firstSection(data.permissions);
  return (
    <Link href={section?.href ?? "/"} className="underline">
      Back to {section?.label ?? "the admin"}
    </Link>
  );
}

export default function Forbidden() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">No access</h1>
      <p className="text-muted-foreground">Your role doesn&apos;t include permission for this page.</p>
      <Suspense fallback={null}>
        <BackLink />
      </Suspense>
    </main>
  );
}
