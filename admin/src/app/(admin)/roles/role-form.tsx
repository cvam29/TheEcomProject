"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Check, Field, FormError, type FormState } from "@/components/form";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  onDelete?: () => Promise<FormState>;
  allPermissions: string[];
  role?: { name: string; permissions: string[] };
  locked?: boolean;
};

export function RoleForm({ action, onDelete, allPermissions, role, locked }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [del, deleteAction, deleting] = useActionState(async () => onDelete!(), {});
  // "products.view" -> area "products", grouped into one row per area.
  const areas = Map.groupBy(allPermissions, (p) => p.split(".")[0]);

  return (
    <div className="max-w-lg space-y-6">
      <ActionForm action={formAction} className="space-y-4">
        <fieldset disabled={locked} className="space-y-4">
          <Field label="Name" name="name" defaultValue={role?.name} required maxLength={100} />
          <div className="space-y-2">
            <p className="text-sm font-medium">Permissions</p>
            {[...areas].map(([area, perms]) => {
              const label = area[0].toUpperCase() + area.slice(1);
              return (
                <div key={area} className="flex items-center gap-4">
                  <span className="w-28 text-sm">{label}</span>
                  {perms.map((p) => (
                    <Check
                      key={p}
                      label={p.split(".")[1]}
                      aria-label={`${label}: ${p.split(".")[1]}`}
                      name="permissions"
                      value={p}
                      defaultChecked={role?.permissions.includes(p)}
                    />
                  ))}
                </div>
              );
            })}
          </div>
          <FormError error={state.error} />
          {!locked && (
            <Button type="submit" disabled={pending}>
              Save
            </Button>
          )}
        </fieldset>
      </ActionForm>
      {onDelete && !locked && (
        <form action={deleteAction} className="space-y-2">
          <FormError error={del.error} />
          <Button type="submit" variant="destructive" disabled={deleting}>
            Delete role
          </Button>
        </form>
      )}
    </div>
  );
}
