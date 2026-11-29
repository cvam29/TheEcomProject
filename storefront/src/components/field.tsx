import type { ComponentProps, ReactNode } from "react";

/** Label above an input, optional help, optional error (sets aria-invalid and aria-describedby). */
export function Field({ label, name, help, error, id = `f-${name}`, ...props }: ComponentProps<"input"> & { label: string; name: string; help?: ReactNode; error?: string }) {
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input className="input" id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...props} />
      {help && (
        <p id={`${id}-help`} className="help">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="err">
          {error}
        </p>
      )}
    </div>
  );
}
