"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ActionForm, type FormState } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, SelectField } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Notice } from "@/components/ui/notice";

export type DiscountValues = {
  code: string;
  type: "Percent" | "Fixed";
  value: number;
  minSubtotal: number | null;
  maxUses: number | null;
  usedCount: number;
  startsAt: string | null; // yyyy-MM-dd, IST
  endsAt: string | null;
  isActive: boolean;
};

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  /** Without discounts.manage the form is shown read-only, with no Save. */
  manage: boolean;
  discount?: DiscountValues;
};

/** Code, type, value, limits and availability of a discount. */
export function DiscountForm({ action, manage, discount }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const fieldError = (name: string) => (state.field === name ? state.error : undefined);
  return (
    <ActionForm action={formAction}>
      <fieldset disabled={!manage} className="contents">
        <FormPage
          back={{ href: "/discounts", label: "Discounts" }}
          title={discount?.code ?? "New discount"}
          description={discount ? `Used ${discount.maxUses ? `${discount.usedCount} of ${discount.maxUses}` : discount.usedCount} ${discount.usedCount === 1 && !discount.maxUses ? "time" : "times"}` : undefined}
          actions={
            manage && (
              <>
                <Link href="/discounts" className={buttonVariants({ variant: "secondary" })}>
                  Cancel
                </Link>
                <Button type="submit" variant="primary" pending={pending} pendingLabel={discount ? "Saving…" : "Creating…"}>
                  {discount ? "Save changes" : "Create discount"}
                </Button>
              </>
            )
          }
          side={
            <Card title="Availability">
              <Checkbox label="Active" help="Untick to stop the code working without deleting it" name="isActive" defaultChecked={discount?.isActive ?? true} />
            </Card>
          }
        >
          {state.error && !state.field && <Notice tone="danger">{state.error}</Notice>}
          <Card title="Discount">
            <Field label="Code" name="code" defaultValue={discount?.code} required maxLength={50} help="Shoppers can type it in any letter case" error={fieldError("code")} />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Type" name="type" defaultValue={discount?.type ?? "Fixed"} error={fieldError("type")}>
                <option value="Fixed">Fixed amount</option>
                <option value="Percent">Percentage</option>
              </SelectField>
              <Field
                label="Value"
                name="value"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                defaultValue={discount?.value}
                help="Rupees for a fixed amount, up to 100 for a percentage"
                error={fieldError("value")}
              />
            </div>
          </Card>
          <Card title="Limits" actions={<p className="text-[13px] text-ink-muted">Leave blank for no limit</p>}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Minimum order" name="minSubtotal" type="number" inputMode="decimal" step="0.01" min="0" defaultValue={discount?.minSubtotal ?? ""} help="Rupees, before shipping" error={fieldError("minSubtotal")} />
              <Field label="Maximum uses" name="maxUses" type="number" inputMode="numeric" step="1" min="1" defaultValue={discount?.maxUses ?? ""} error={fieldError("maxUses")} />
              <Field label="Starts" name="startsAt" type="date" defaultValue={discount?.startsAt ?? ""} help="From the start of this day, India time" error={fieldError("startsAt")} />
              <Field label="Ends" name="endsAt" type="date" defaultValue={discount?.endsAt ?? ""} help="Until the end of this day, India time" error={fieldError("endsAt")} />
            </div>
          </Card>
        </FormPage>
      </fieldset>
    </ActionForm>
  );
}
