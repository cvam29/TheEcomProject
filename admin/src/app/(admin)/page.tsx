import { Suspense } from "react";
import { connection } from "next/server";
import { api } from "@/lib/api";

async function Content() {
  await connection();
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
