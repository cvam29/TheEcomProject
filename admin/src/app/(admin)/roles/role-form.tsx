"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Check as CheckIcon } from "lucide-react";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FormSection } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { areaOrder, capitalize as title } from "./permissions";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  onDelete?: () => Promise<FormState>;
  allPermissions: string[];
  role?: { name: string; permissions: string[] };
  locked?: boolean;
};

const LEVELS = ["view", "manage"] as const;

/** `manage` implies `view` here: a client-side convenience, the API accepts either set. */
function withImplied(perms: Iterable<string>) {
  const set = new Set(perms);
  for (const p of set) if (p.endsWith(".manage")) set.add(p.replace(/\.manage$/, ".view"));
  return set;
}

export function RoleForm({ action, onDelete, allPermissions, role, locked }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [del, deleteAction, deleting] = useActionState(async () => onDelete!(), {});
  const [checked, setChecked] = useState(() => withImplied(role?.permissions ?? []));
  const available = new Set(allPermissions);
  // One row per area ("products.view" -> "products").
  const areas = [...new Set(allPermissions.map((p) => p.split(".")[0]))].sort(areaOrder);

  const toggle = (p: string, on: boolean) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(p);
      else next.delete(p);
      return withImplied(next);
    });

  return (
    <div className="max-w-[560px] space-y-8">
      <ActionForm action={formAction} className="space-y-8">
        <fieldset disabled={locked} className="space-y-8">
          <Field label="Name" name="name" defaultValue={role?.name} required maxLength={100} />
          <FormSection title="Permissions">
            <div className="overflow-x-auto rounded-lg border bg-surface">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b">
                    <th scope="col" className="h-12 px-4 text-sm font-medium text-ink-muted">
                      Area
                    </th>
                    {LEVELS.map((l) => (
                      <th key={l} scope="col" className="h-12 w-24 px-4 text-center text-sm font-medium text-ink-muted">
                        {title(l)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {areas.map((area) => (
                    <tr key={area} className="h-12 border-b last:border-b-0">
                      <th scope="row" className="px-4 font-normal">
                        {title(area)}
                      </th>
                      {LEVELS.map((level) => {
                        const p = `${area}.${level}`;
                        if (!available.has(p)) return <td key={level} />;
                        // Read-only (Owner): plain marks, since disabled checkboxes render too faint to read.
                        if (locked)
                          return (
                            <td key={level} className="px-4 text-center">
                              {checked.has(p) && (
                                <CheckIcon role="img" aria-label={`${title(area)}: ${level}`} className="inline size-5" />
                              )}
                            </td>
                          );
                        // View is held on (and still submitted, via the hidden input) while Manage is ticked.
                        const implied = level === "view" && checked.has(`${area}.manage`);
                        return (
                          <td key={level} className="px-4 text-center">
                            <Checkbox
                              aria-label={`${title(area)}: ${level}`}
                              name="permissions"
                              value={p}
                              checked={checked.has(p)}
                              disabled={implied || undefined}
                              onChange={(e) => toggle(p, e.target.checked)}
                              className="align-middle"
                            />
                            {implied && <input type="hidden" name="permissions" value={p} />}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!locked && <p className="text-sm text-ink-muted">Manage includes view.</p>}
          </FormSection>
          {state.error && <Notice tone="danger">{state.error}</Notice>}
          {!locked && (
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="primary" pending={pending} pendingLabel={role ? "Saving…" : "Creating…"}>
                {role ? "Save changes" : "Create role"}
              </Button>
              <Link href="/roles" className={buttonVariants({ variant: "secondary" })}>
                Cancel
              </Link>
            </div>
          )}
        </fieldset>
      </ActionForm>
      {onDelete && !locked && (
        <form action={deleteAction} className="space-y-3">
          {del.error && <Notice tone="danger">{del.error}</Notice>}
          <Button type="submit" variant="danger" pending={deleting} pendingLabel="Deleting…">
            Delete role
          </Button>
        </form>
      )}
    </div>
  );
}
