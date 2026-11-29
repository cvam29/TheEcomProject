import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<"input">, "type"> & { label?: ReactNode; help?: ReactNode };

/**
 * Native checkbox (works without JavaScript), ticked in the brand panel colour. With `label` it renders label +
 * optional muted help text (linked by aria-describedby); without, just the box: give it an aria-label
 * (e.g. inside a table cell).
 */
export function Checkbox({ label, help, id, className, ...props }: Props) {
  const auto = useId();
  const boxId = id ?? auto;
  const box = (
    <input
      type="checkbox"
      id={boxId}
      aria-describedby={help ? `${boxId}-help` : undefined}
      className={cn("size-4 shrink-0 accent-panel disabled:cursor-not-allowed aria-disabled:cursor-not-allowed", !label && className)}
      {...props}
    />
  );
  if (!label) return box;
  return (
    <div className={cn("flex gap-2.5", className)}>
      <span className="flex h-5 items-center">{box}</span>
      <div>
        <label htmlFor={boxId} className="font-medium">
          {label}
        </label>
        {help && (
          <p id={`${boxId}-help`} className="text-[13px] text-ink-muted">
            {help}
          </p>
        )}
      </div>
    </div>
  );
}
