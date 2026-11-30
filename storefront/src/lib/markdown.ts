import "server-only";

// The help pages' Markdown (src/content/help/*.md), turned into HTML on the server. Only what those pages need:
// `##` and `###` headings (a `#` heading is a `##`: the page's own title is the h1), paragraphs, `- ` lists,
// **bold** and [links](/path). Everything else is shown as typed, and all text is HTML-escaped.
// ponytail: a small subset on purpose; add a Markdown library if a fork's pages need tables or images.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Links to a path on this site, the web, an email address or a phone number; anything else stays plain text. */
const SAFE_HREF = /^(\/(?![/\\])|https?:\/\/|mailto:|tel:)/i;

const inline = (text: string) =>
  esc(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => (SAFE_HREF.test(href) ? `<a href="${href}">${label}</a>` : label));

export function markdown(src: string): string {
  const out: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    if (list.length) out.push(`<ul>${list.map((item) => `<li>${inline(item)}</li>`).join("")}</ul>`);
    para = [];
    list = [];
  };
  for (const line of src.split(/\r?\n/).map((l) => l.trim())) {
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const item = /^-\s+(.+)$/.exec(line);
    if (!line || heading || (item && para.length) || (!item && list.length)) flush();
    if (heading) {
      const level = Math.max(2, heading[1].length);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (item) list.push(item[1]);
    else if (line) para.push(line);
  }
  flush();
  return out.join("\n");
}
