import Link from "next/link";

type Props = {
  /** The page's own path, e.g. `/staff/${id}`. The first tab links here, the others add `?tab=<id>`. */
  path: string;
  tabs: { id: string; label: string }[];
  /** The `tab` search param (anything unknown shows the first tab). */
  current: string | string[] | undefined;
};

/** The tab the URL asks for: one of `tabs`, else the first. Use it to pick what the page renders. */
export const currentTab = (tabs: Props["tabs"], current: Props["current"]) =>
  tabs.find((t) => t.id === current)?.id ?? tabs[0].id;

/**
 * Tabs on a detail page. Server-rendered links driven by `?tab=`, so they work without JavaScript, and switching
 * tabs (a search-param change) doesn't replay the page fade. The current tab has aria-current="page".
 */
export function Tabs({ path, tabs, current }: Props) {
  const active = currentTab(tabs, current);
  return (
    <nav aria-label="Tabs" className="-mt-2 flex gap-6 overflow-x-auto border-b border-line">
      {tabs.map((t, i) => (
        <Link
          key={t.id}
          href={i === 0 ? path : `${path}?tab=${t.id}`}
          aria-current={t.id === active ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent pt-2 pb-2.5 font-medium whitespace-nowrap text-ink-muted transition-colors hover:text-ink aria-[current=page]:border-panel aria-[current=page]:text-ink motion-reduce:transition-none"
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
