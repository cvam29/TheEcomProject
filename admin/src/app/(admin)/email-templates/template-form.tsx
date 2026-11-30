"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, TextareaField } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Notice } from "@/components/ui/notice";
import { previewTemplate, type Content, type Preview, type TemplateState } from "./actions";

export type Template = {
  key: string;
  name: string;
  sentWhen: string;
  subject: string;
  heading: string;
  body: string;
  buttonLabel: string | null;
  isEnabled: boolean;
  placeholders: string[];
};

type Props = {
  /** The bound Server Action (`saveTemplate.bind(null, key)` in the page), so a post without JavaScript gets its result back. */
  action: (s: TemplateState, f: FormData) => Promise<TemplateState>;
  template: Template;
  preview?: Preview;
  me: string;
  storeName: string;
};

const SAMPLE_TO = "ananya.rao@gmail.com";

const contentOf = (form: HTMLFormElement): Content => {
  const f = new FormData(form);
  const button = String(f.get("buttonLabel") ?? "").trim();
  return { subject: String(f.get("subject") ?? ""), heading: String(f.get("heading") ?? ""), body: String(f.get("body") ?? ""), buttonLabel: button || null };
};

/**
 * Subject, heading, message, button label and on/off, with the email as it will look beside them. The preview is the API's own
 * rendering in a sandboxed iframe (no scripts). With JavaScript it follows what you type; without, "Update preview" posts the form.
 */
export function TemplateForm({ action, template: t, preview, me, storeName }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [intent, setIntent] = useState<string | null>(null);
  const [live, setLive] = useState<Preview | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);
  const v = state.values ?? t;
  const shown = live ?? state.preview ?? preview;
  const err = (name: string) => (state.field === name ? state.error : undefined);

  // The live preview: a moment after typing stops, render the words as they stand. A stale answer never replaces a newer one.
  const follow = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (!form.current) return;
      const n = ++seq.current;
      const r = await previewTemplate(t.key, contentOf(form.current));
      if (n === seq.current && r.preview) setLive(r.preview);
    }, 250);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ActionForm action={formAction} ref={form} onInput={follow} onData={(d) => setIntent(String(d.get("intent") ?? "save"))}>
      <FormPage
        back={{ href: "/email-templates", label: "Email templates" }}
        title={t.name}
        description={`Sent when ${t.sentWhen.charAt(0).toLowerCase()}${t.sentWhen.slice(1)}`}
        wide
        actions={
          <>
            <Link href="/email-templates" className={buttonVariants({ variant: "secondary" })}>
              Cancel
            </Link>
            <Button type="submit" variant="primary" pending={pending && intent === "save"} pendingLabel="Saving…">
              Save changes
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
          <div className="grid grid-cols-1 gap-6">
            {state.error && !state.field && <Notice tone="danger">{state.error}</Notice>}
            <Card title="Content">
              <Field label="Subject" name="subject" defaultValue={v.subject} required maxLength={200} error={err("subject")} />
              <Field label="Heading" name="heading" defaultValue={v.heading} required maxLength={200} error={err("heading")} />
              <TextareaField
                label="Message"
                name="body"
                defaultValue={v.body}
                required
                maxLength={4000}
                rows={4}
                help="Plain text. Leave a blank line between paragraphs."
                error={err("body")}
              />
              <Field label="Button label" name="buttonLabel" defaultValue={v.buttonLabel ?? ""} maxLength={60} help="Leave blank for no button" error={err("buttonLabel")} />
              <div className="grid gap-1.5">
                <p className="text-[13px] text-ink-muted">These are filled in when the email is sent</p>
                <ul className="flex flex-wrap gap-1" aria-label="Placeholders">
                  {t.placeholders.map((p) => (
                    <li key={p}>
                      <code className="rounded-md border border-line bg-canvas px-1.5 font-mono text-[12px] leading-5">{`{{${p}}}`}</code>
                    </li>
                  ))}
                </ul>
              </div>
              <noscript>
                <Button type="submit" name="intent" value="preview" formNoValidate size="sm">
                  Update preview
                </Button>
              </noscript>
            </Card>
            <Card title="Sending">
              <Checkbox
                label="Send this email"
                name="isEnabled"
                defaultChecked={v.isEnabled}
                help={`Untick to stop sending it when ${t.sentWhen.charAt(0).toLowerCase()}${t.sentWhen.slice(1)}`}
              />
              {state.sent && (
                <p role="status" className="text-[13px] text-success">
                  Test email sent to {state.sent}.
                </p>
              )}
              <Button type="submit" name="intent" value="test" pending={pending && intent === "test"} pendingLabel="Sending…">
                Send a test to {me}
              </Button>
            </Card>
          </div>
          <section
            aria-label="Preview"
            className="overflow-hidden rounded-xl border border-line bg-surface shadow-lift lg:sticky lg:top-[var(--form-side-top)]"
          >
            <div className="grid gap-0.5 border-b border-line px-5 py-3.5">
              <b className="font-semibold" data-testid="preview-subject">
                {shown?.subject ?? t.subject}
              </b>
              <span className="text-[13px] text-ink-muted">
                From {storeName} to {SAMPLE_TO}
              </span>
            </div>
            {shown ? (
              <PreviewFrame html={shown.html} />
            ) : (
              <p className="px-5 py-10 text-center text-ink-muted">The preview isn&apos;t available right now.</p>
            )}
          </section>
        </div>
      </FormPage>
    </ActionForm>
  );
}

/**
 * The rendered email in a sandbox: no scripts run in it (no allow-scripts), and its links can't leave the frame. Same-origin only
 * so the page can read its height and show the whole email; without JavaScript it keeps a fixed height and scrolls.
 */
function PreviewFrame({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const fit = () => {
    const f = frame.current;
    const h = f?.contentDocument?.body?.scrollHeight; // the body, not the root: the root is never shorter than the frame
    if (f && h) f.style.height = `${h}px`;
  };
  useEffect(fit, [html]);
  return <iframe ref={frame} title="Email preview" sandbox="allow-same-origin" srcDoc={html} onLoad={fit} className="block h-[760px] w-full bg-canvas" />;
}
