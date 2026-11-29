import "server-only";
import { api } from "@/lib/api";
import type { components } from "@/lib/schema";

type Node = components["schemas"]["CategoryNode"];
export type Row = Node & { depth: number; siblings: string[]; index: number };

/** The category tree in display order, flattened: each row knows its depth and its siblings (the unit the reorder endpoint takes). */
export async function categoryRows(): Promise<Row[]> {
  const { data: roots = [] } = await api().GET("/admin/categories");
  const out: Row[] = [];
  const walk = (nodes: Node[], depth: number) =>
    nodes.forEach((n, index) => {
      out.push({ ...n, depth, siblings: nodes.map((s) => s.id), index });
      walk(n.children, depth + 1);
    });
  walk(roots, 0);
  return out;
}

/** Parents a category can move under: everything except itself and its own subtree (rows are in tree order). */
export function parentOptions(rows: Row[], selfId?: string) {
  const skip = new Set<string>();
  for (const r of rows) if (r.id === selfId || (r.parentId && skip.has(r.parentId))) skip.add(r.id);
  return rows.filter((r) => !skip.has(r.id)).map((r) => ({ id: r.id, label: "– ".repeat(r.depth) + r.name }));
}
