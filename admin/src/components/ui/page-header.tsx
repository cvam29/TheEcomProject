import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

type Props = {
  title: ReactNode;
  /** One muted line under the title. */
  description?: ReactNode;
  /** A link back to the list above this page, shown above the title. */
  back?: { href: string; label: string };
  /** Right side; the primary action last. */
  actions?: ReactNode;
};

/** Top of every signed-in screen: optional back link, h1, optional description, actions on the right. */
export function PageHeader({ title, description, back, actions }: Props) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 rounded-sm text-ink-muted hover:text-ink">
            <ChevronLeft aria-hidden size={16} strokeWidth={1.5} />
            {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-semibold tracking-[-0.01em] break-words">{title}</h1>
        {description && <p className="mt-0.5 max-w-[80ch] text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
