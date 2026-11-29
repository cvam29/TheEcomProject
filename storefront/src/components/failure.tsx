import type { FailureView } from "@/lib/api";
import { PageEnter } from "./motion/page-enter";

const TITLES: Record<FailureView["kind"], string> = {
  unreachable: "We can't reach the shop right now",
  "rate-limited": "Slow down a moment",
  "not-found": "We can't find that page",
  invalid: "That didn't work",
};

/** What a page shows when its API calls fail (failureView): a plain page with a retry link, no stack trace. */
export function Failure({ view, retry }: { view: FailureView; retry: string }) {
  return (
    <PageEnter className="wrap stack">
      <h1 className="page-t">{TITLES[view.kind]}</h1>
      <p>{view.message}</p>
      <p>
        <a className="btn" href={retry}>
          Try again
        </a>
      </p>
    </PageEnter>
  );
}
