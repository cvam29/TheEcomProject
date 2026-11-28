import { useId, type ComponentProps, type ReactNode } from "react";
import { Input } from "./input";

type FieldProps = ComponentProps<"input"> & { label: string; help?: ReactNode; error?: string };

/** Label above an Input, optional muted help, optional error (sets aria-invalid + aria-describedby). */
export function Field({ label, help, error, id, ...props }: FieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const describedBy = [help && `${inputId}-help`, error && `${inputId}-error`].filter(Boolean).join(" ");
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block font-medium">
        {label}
      </label>
      <Input id={inputId} aria-invalid={error ? true : undefined} aria-describedby={describedBy || undefined} {...props} />
      {help && (
        <p id={`${inputId}-help`} className="text-sm text-ink-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A titled group of fields in a form ("Details", "Roles"). Pass `disabled` to make the whole group read-only. */
export function FormSection({ title, children, ...props }: ComponentProps<"fieldset"> & { title: string }) {
  return (
    <fieldset {...props}>
      <legend className="text-lg font-semibold">{title}</legend>
      <div className="mt-4 space-y-4">{children}</div>
    </fieldset>
  );
}
