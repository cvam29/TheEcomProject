"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { Check as CheckIcon } from "lucide-react";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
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
const cell = "border-b border-line bg-tint px-5 py-2.5 text-xs font-medium text-ink-muted";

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
  const noteId = useId();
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
    <div className="grid max-w-[640px] gap-6">
      <ActionForm action={formAction}>
        <FormPage
          back={{ href: "/roles", label: "Roles" }}
          title={role?.name ?? "New role"}
          actions={
            !locked && (
              <>
                <Link href="/roles" className={buttonVariants({ variant: "secondary" })}>
                  Cancel
                </Link>
                <Button type="submit" variant="primary" pending={pending} pendingLabel={role ? "Saving…" : "Creating…"}>
                  {role ? "Save changes" : "Create role"}
                </Button>
              </>
            )
          }
        >
          {locked && <Notice>The Owner role always has every permission and can&apos;t be edited.</Notice>}
          {state.error && <Notice tone="danger">{state.error}</Notice>}
          <fieldset disabled={locked} className="grid min-w-0 gap-6">
            <Card>
              <Field label="Name" name="name" defaultValue={role?.name} required maxLength={100} />
            </Card>
            <Card
              title="Permissions"
              actions={
                <p id={noteId} className="text-[13px] text-ink-muted">
                  Manage includes view.
                </p>
              }
              flush
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      <th scope="col" className={cell}>
                        Area
                      </th>
                      {LEVELS.map((l) => (
                        <th key={l} scope="col" className={`${cell} w-24 text-center`}>
                          {title(l)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {areas.map((area) => (
                      <tr key={area} className="h-11 border-b border-line last:border-b-0">
                        <th scope="row" className="px-5 font-medium">
                          {title(area)}
                        </th>
                        {LEVELS.map((level) => {
                          const p = `${area}.${level}`;
                          if (!available.has(p)) return <td key={level} />;
                          // Read-only (Owner): plain marks, since disabled checkboxes render too faint to read.
                          if (locked)
                            return (
                              <td key={level} className="px-5 text-center">
                                {checked.has(p) && (
                                  <CheckIcon role="img" aria-label={`${title(area)}: ${level}`} strokeWidth={1.5} className="inline size-4 text-panel" />
                                )}
                              </td>
                            );
                          // View is held on while Manage is ticked: aria-disabled (not disabled), so it keeps its colour,
                          // is still submitted, and the note says why.
                          const implied = level === "view" && checked.has(`${area}.manage`);
                          return (
                            <td key={level} className="px-5 text-center">
                              <Checkbox
                                aria-label={`${title(area)}: ${level}`}
                                aria-disabled={implied || undefined}
                                aria-describedby={implied ? noteId : undefined}
                                name="permissions"
                                value={p}
                                checked={checked.has(p)}
                                onChange={(e) => !implied && toggle(p, e.target.checked)}
                                className="align-middle"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </fieldset>
        </FormPage>
      </ActionForm>
      {onDelete && !locked && (
        <form action={deleteAction}>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-semibold">Delete role</h2>
                <p className="text-[13px] text-ink-muted">Staff with only this role lose their access.</p>
              </div>
              <Button type="submit" variant="danger" pending={deleting} pendingLabel="Deleting…">
                Delete role
              </Button>
            </div>
            {del.error && <Notice tone="danger">{del.error}</Notice>}
          </Card>
        </form>
      )}
    </div>
  );
}
