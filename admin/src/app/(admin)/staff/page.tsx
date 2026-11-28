import { Suspense } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";

async function Content({ searchParams }: PageProps<"/staff">) {
  await requirePermission("staff.manage");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const { data } = await api().GET("/admin/staff", { params: { query: { page } } });
  if (!data) throw new Error("Could not load staff");
  const pages = Math.ceil(Number(data.total) / Number(data.pageSize));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Staff</h1>
        <Link href="/staff/new" className="underline">
          New staff member
        </Link>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-2">Email</th>
            <th>Name</th>
            <th>Roles</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((u) => (
            <tr key={u.id} className="border-t">
              <td className="py-2">
                <Link href={`/staff/${u.id}`} className="underline">
                  {u.email}
                </Link>
              </td>
              <td>{u.fullName}</td>
              <td>{u.roles.join(", ")}</td>
              <td>{u.isBlocked ? "Blocked" : "Active"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pages > 1 && (
        <div className="flex gap-4 text-sm">
          {page > 1 && <Link href={`/staff?page=${page - 1}`}>Previous</Link>}
          <span>
            Page {page} of {pages}
          </span>
          {page < pages && <Link href={`/staff?page=${page + 1}`}>Next</Link>}
        </div>
      )}
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function StaffPage(props: PageProps<"/staff">) {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <Content {...props} />
    </Suspense>
  );
}
