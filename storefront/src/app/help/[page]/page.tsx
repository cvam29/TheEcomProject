import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageEnter } from "@/components/motion/page-enter";
import { store } from "@/content/store";
import { markdown } from "@/lib/markdown";

const find = (slug: string) => store.help.find((h) => h.slug === slug);

export async function generateMetadata({ params }: PageProps<"/help/[page]">): Promise<Metadata> {
  const help = find((await params).page);
  return help ? { title: help.title } : {};
}

/**
 * Spec §7.1: a help page, `src/content/help/<slug>.md` for each entry of `store.help` (its title is the h1, the file
 * the body). Any other slug is the not-found page, so nothing else on disk can be read. The files ship with the
 * server build through `outputFileTracingIncludes` (next.config.ts).
 */
export default async function HelpPage({ params }: PageProps<"/help/[page]">) {
  const help = find((await params).page);
  if (!help) notFound();
  // An entry in store.help whose .md file is missing is not found, not a 500.
  const body = await readFile(join(process.cwd(), "src/content/help", `${help.slug}.md`), "utf8").catch((e) => {
    if (e?.code === "ENOENT") notFound();
    throw e;
  });
  return (
    <PageEnter className="wrap">
      <div className="stack wide" style={{ maxWidth: 760 }}>
        <h1 className="page-t">{help.title}</h1>
        <div className="panel">
          <div className="prose" dangerouslySetInnerHTML={{ __html: markdown(body) }} />
        </div>
      </div>
    </PageEnter>
  );
}
