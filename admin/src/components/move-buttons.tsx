import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Move up / Move down for one row of an ordered list. Each is a plain form that posts the whole sibling order with this
 * row swapped (`ids`), so it works without JavaScript; `action` reads `formData.getAll("ids")`. Edge rows get a disabled button.
 */
export function MoveButtons({ name, ids, index, action }: { name: string; ids: string[]; index: number; action: (f: FormData) => void }) {
  const swapped = (to: number) => {
    const next = [...ids];
    [next[index], next[to]] = [next[to], next[index]];
    return next;
  };
  return (
    <div className="flex justify-end gap-1">
      {(
        [
          ["up", -1, ChevronUp],
          ["down", 1, ChevronDown],
        ] as const
      ).map(([dir, step, Icon]) => {
        const to = index + step;
        const ok = to >= 0 && to < ids.length;
        return (
          <form key={dir} action={action}>
            {(ok ? swapped(to) : ids).map((id) => (
              <input key={id} type="hidden" name="ids" value={id} />
            ))}
            <Button type="submit" variant="ghost" size="sm" disabled={!ok} aria-label={`Move ${name} ${dir}`} title={`Move ${dir}`}>
              <Icon aria-hidden strokeWidth={1.5} />
            </Button>
          </form>
        );
      })}
    </div>
  );
}
