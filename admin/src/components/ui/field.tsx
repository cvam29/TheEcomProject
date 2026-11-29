import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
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

const box =
  "w-full rounded-lg border border-input bg-surface text-sm text-ink focus-visible:border-ink aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-muted";

type Wrap = { label: string; help?: ReactNode; error?: string; id?: string };

/** Shared label/help/error wrapper for the controls below; `describedBy` goes on the control. */
function Labelled({ label, help, error, id, children }: Wrap & { children: (p: { id: string; describedBy?: string; invalid?: true }) => ReactNode }) {
  const auto = useId();
  const cid = id ?? auto;
  const describedBy = [help && `${cid}-help`, error && `${cid}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={cid} className="block text-[13px] font-medium">
        {label}
      </label>
      {children({ id: cid, describedBy, invalid: error ? true : undefined })}
      {help && (
        <p id={`${cid}-help`} className="text-[13px] text-ink-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={`${cid}-error`} className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A native <select> (works without JavaScript) with the Field's label, help and error. */
export function SelectField({ label, help, error, id, className, ...props }: ComponentProps<"select"> & Wrap) {
  return (
    <Labelled label={label} help={help} error={error} id={id}>
      {(a) => <select id={a.id} aria-describedby={a.describedBy} aria-invalid={a.invalid} className={cn(box, "h-9 px-2.5", className)} {...props} />}
    </Labelled>
  );
}

/** A multi-line input with the Field's label, help and error. */
export function TextareaField({ label, help, error, id, className, ...props }: ComponentProps<"textarea"> & Wrap) {
  return (
    <Labelled label={label} help={help} error={error} id={id}>
      {(a) => <textarea id={a.id} aria-describedby={a.describedBy} aria-invalid={a.invalid} className={cn(box, "min-h-24 px-3 py-2", className)} {...props} />}
    </Labelled>
  );
}
