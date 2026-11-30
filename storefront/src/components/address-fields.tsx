import type { ReactNode } from "react";
import { Field } from "./field";

export type AddressField = "fullName" | "phone" | "line1" | "line2" | "city" | "pincode" | "stateCode";

/**
 * The address inputs of the checkout and of a saved address, named as the API names them, with each one's error.
 * `stateAction` sits beside the state (the checkout's Update).
 */
export function AddressFields({
  values: v,
  errors,
  states,
  stateCode,
  stateAction,
}: {
  values: Partial<Record<AddressField, string>>;
  errors: Partial<Record<string, string>>;
  states: { code: string; name: string }[];
  stateCode?: string | null;
  stateAction?: ReactNode;
}) {
  const field = (name: AddressField) => ({ name, defaultValue: v[name] ?? "", error: errors[name] });
  const select = (
    <select
      className="input"
      id="f-stateCode"
      name="stateCode"
      required
      defaultValue={v.stateCode ?? stateCode ?? ""}
      aria-invalid={errors.stateCode ? true : undefined}
      aria-describedby={errors.stateCode ? "f-stateCode-error" : undefined}
    >
      <option value="">Choose a state</option>
      {states.map((s) => (
        <option key={s.code} value={s.code}>
          {s.name}
        </option>
      ))}
    </select>
  );
  return (
    <>
      <Field label="Full name" autoComplete="name" required {...field("fullName")} />
      <Field label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" required {...field("phone")} />
      <Field label="Flat, house, street" autoComplete="address-line1" required {...field("line1")} />
      <Field label="Area, landmark (optional)" autoComplete="address-line2" {...field("line2")} />
      <div className="cols2">
        <Field label="City" autoComplete="address-level2" required {...field("city")} />
        <Field label="PIN code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="postal-code" required {...field("pincode")} />
      </div>
      <div className="field">
        <label htmlFor="f-stateCode">State</label>
        {stateAction ? (
          <div className="row nowrap">
            {select}
            {stateAction}
          </div>
        ) : (
          select
        )}
        {errors.stateCode && (
          <p className="err" id="f-stateCode-error">
            {errors.stateCode}
          </p>
        )}
      </div>
    </>
  );
}
