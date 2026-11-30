import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function EmailTemplatesPage({ searchParams }: PageProps<"/email-templates">) {
  await requirePermission("settings.manage");
  const { data: templates = [] } = await api().GET("/admin/email-templates");
  const { saved } = await searchParams;
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Email templates" description="The emails shoppers get from the store, and what each one says" />
      <FlashNotice message={flashMessage(saved)} />
      <DataTable
        rows={templates}
        rowKey={(t) => t.key}
        rowHref={(t) => `/email-templates/${t.key}`}
        empty={<EmptyState>Restart the API to set up the email templates.</EmptyState>}
        columns={[
          { header: "Email", cell: (t) => <span className="font-medium">{t.name}</span> },
          { header: "Sent when", className: "max-md:hidden", cell: (t) => <span className="text-ink-muted">{t.sentWhen}</span> },
          { header: "Subject", className: "max-sm:hidden", cell: (t) => t.subject },
          { header: "Sending", cell: (t) => <StatusDot tone={t.isEnabled ? "success" : "idle"}>{t.isEnabled ? "On" : "Off"}</StatusDot> },
        ]}
        footer={<span>{templates.length} emails</span>}
      />
    </div>
  );
}
