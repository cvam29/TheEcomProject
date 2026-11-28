import { Suspense } from "react";
import { connection } from "next/server";
import { api } from "@/lib/api";

async function StoreName() {
  await connection(); // render per request, never at build time
  const { data, error } = await api().GET("/store/settings");
  if (!data) throw new Error(`Could not load store settings: ${JSON.stringify(error)}`);
  return <h1 className="text-2xl font-semibold">{data.name}</h1>;
}

export default function Home() {
  return (
    <main className="p-8">
      <Suspense fallback={<p>Loading...</p>}>
        <StoreName />
      </Suspense>
    </main>
  );
}
