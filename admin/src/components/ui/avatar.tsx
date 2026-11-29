import { initials } from "@/lib/utils";

/** A person's initials in a tinted circle (account row, staff list). Decorative: the name is always next to it. */
export function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-mark-tint text-[11px] font-semibold text-panel">
      {initials(name)}
    </span>
  );
}
