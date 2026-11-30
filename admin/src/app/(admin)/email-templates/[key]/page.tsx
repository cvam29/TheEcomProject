import { notFound } from "next/navigation";
import { brand } from "@/brand";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import { saveTemplate } from "../actions";
import { TemplateForm } from "../template-form";

// No <Suspense>: the page, preview included, is in the first HTML and shows without JavaScript.
export default async function EmailTemplatePage({ params }: PageProps<"/email-templates/[key]">) {
  const me = await requirePermission("settings.manage");
  const { key } = await params;
  const { data: t } = await api().GET("/admin/email-templates/{key}", { params: { path: { key } } });
  if (!t) notFound();
  const [{ data: preview }, settings] = await Promise.all([
    api().POST("/admin/email-templates/{key}/preview", {
      params: { path: { key } },
      body: { subject: t.subject, heading: t.heading, body: t.body, buttonLabel: t.buttonLabel },
    }),
    getSettings(),
  ]);
  return (
    <TemplateForm
      action={saveTemplate.bind(null, key)}
      template={t}
      preview={preview && { subject: preview.subject, html: preview.html }}
      me={me.email}
      storeName={settings?.name ?? brand.appName}
    />
  );
}
