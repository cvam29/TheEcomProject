"use client";

import { useId, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Bold, Heading3, Italic, Link2, List, ListOrdered, RemoveFormatting } from "lucide-react";
import { cn } from "@/lib/utils";

const never = () => () => {};

const TOOLS = [
  ["Bold", Bold],
  ["Italic", Italic],
  ["Heading", Heading3],
  ["Bulleted list", List],
  ["Numbered list", ListOrdered],
  ["Link", Link2],
  ["Clear formatting", RemoveFormatting],
] as const;
type Tool = (typeof TOOLS)[number][0];

// What the editor shows; the API keeps the same tags (spec 7.2: p, br, strong/b, em/i, h3, ul, ol, li, a[href]).
const content =
  "[&_a]:text-panel [&_a]:underline [&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-[15px] [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5";

/**
 * A description field. In the server HTML (and without JavaScript) it is a plain `<textarea name>` of HTML. After
 * hydration the textarea is hidden and kept in step with an editable box and a toolbar for exactly the tags the API
 * keeps. The API sanitises whatever arrives, so pasted styles and unknown tags are stripped on save.
 */
export function RichTextField({ label, name, defaultValue, help, error }: { label: string; name: string; defaultValue: string; help?: ReactNode; error?: string }) {
  const id = useId();
  const enhanced = useSyncExternalStore(never, () => true, () => false); // false while hydrating, then true
  const area = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!enhanced || !box.current || !area.current) return;
    box.current.innerHTML = area.current.value;
    document.execCommand("defaultParagraphSeparator", false, "p");
  }, [enhanced]);

  const sync = () => {
    if (area.current && box.current) area.current.value = box.current.innerHTML;
  };
  const run = (command: string, value?: string) => {
    box.current?.focus();
    document.execCommand(command, false, value);
    sync();
  };
  const apply = (tool: Tool) => {
    if (tool === "Bold") run("bold");
    else if (tool === "Italic") run("italic");
    else if (tool === "Heading") run("formatBlock", document.queryCommandValue("formatBlock") === "h3" ? "p" : "h3");
    else if (tool === "Bulleted list") run("insertUnorderedList");
    else if (tool === "Numbered list") run("insertOrderedList");
    else if (tool === "Link") {
      const url = window.prompt("Link address (https://…)");
      if (url) run("createLink", url);
    } else {
      run("removeFormat");
      run("unlink");
      run("formatBlock", "p");
    }
  };
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <label id={`${id}-label`} htmlFor={enhanced ? undefined : id} className="block text-[13px] font-medium">
        {label}
      </label>
      {enhanced && (
        <div className={cn("overflow-hidden rounded-lg border border-input bg-surface focus-within:border-ink", error && "border-danger")}>
          <div role="toolbar" aria-label={`${label} formatting`} className="flex flex-wrap gap-0.5 border-b border-line px-1.5 py-1">
            {TOOLS.map(([title, Icon]) => (
              <button
                key={title}
                type="button"
                aria-label={title}
                title={title}
                // keep the selection in the editable box
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => apply(title)}
                className="grid size-8 place-items-center rounded-md text-ink-muted hover:bg-hover hover:text-ink [&_svg]:size-4"
              >
                <Icon aria-hidden strokeWidth={1.5} />
              </button>
            ))}
          </div>
          <div
            ref={box}
            role="textbox"
            aria-multiline
            aria-labelledby={`${id}-label`}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            contentEditable
            suppressContentEditableWarning
            onInput={sync}
            onBlur={sync}
            className={cn("min-h-36 px-3 py-2 text-sm", content)}
          />
        </div>
      )}
      <textarea
        ref={area}
        id={id}
        name={name}
        defaultValue={defaultValue}
        hidden={enhanced}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className="min-h-36 w-full rounded-lg border border-input bg-surface px-3 py-2 font-mono text-[13px] text-ink focus-visible:border-ink aria-invalid:border-danger"
      />
      {help && (
        <p id={`${id}-help`} className="text-[13px] text-ink-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The saved description, read-only (the API has sanitised it). */
export function RichTextView({ html }: { html: string }) {
  return <div className={cn("text-sm", content)} dangerouslySetInnerHTML={{ __html: html }} />;
}
