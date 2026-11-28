import { Suspense } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";

async function Content() {
  await requirePermission("staff.manage");
  const { data: roles = [] } = await api().GET("/admin/roles");
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Roles</h1>
        <Link href="/roles/new" className="underline">
          New role
        </Link>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-2">Name</th>
            <th>Permissions</th>
          </tr>
        </thead>
        <tbody>
          {roles.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="py-2">
                <Link href={`/roles/${r.id}`} className="underline">
                  {r.name}
                </Link>
              </td>
              <td className="text-muted-foreground">{r.permissions.join(", ") || "none"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function RolesPage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <Content />
    </Suspense>
  );
}
