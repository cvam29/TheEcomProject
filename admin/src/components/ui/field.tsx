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
      <label htmlFor={inputId} className="block text-[13px] font-medium">
        {label}
      </label>
      <Input id={inputId} aria-invalid={error ? true : undefined} aria-describedby={describedBy || undefined} {...props} />
      {help && (
        <p id={`${inputId}-help`} className="text-[13px] text-ink-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
