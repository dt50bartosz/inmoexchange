"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Link, useRouter } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/Button";
import PanelCard from "@/components/panel/PanelCard";
import LocalTime from "@/components/developers/LocalTime";
import { ADMIN_ROUTES } from "@/lib/constants/admin";
import type { DeveloperLead } from "@/types/developer-leads";
import { deleteDeveloperLeadAction } from "@/app/[locale]/admin/promotoras-llamadas/[id]/server/actions";
import AdminPage from "../ui/AdminPage";
import ConfirmDialog from "../ui/ConfirmDialog";
import { LeadStatusBadge, PhoneLink } from "./lead-ui";
import LogCallForm from "./LogCallForm";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** One developer: details, numbers to call, the call history (newest first) and the "Log call" form. */
export default function LeadDetail({ lead, due }: { lead: DeveloperLead; due: boolean }) {
  // The number to call first (same type and number as mainPhone: the objects differ after leaving the server)
  const mainIndex = lead.mainPhone ? lead.phones.findIndex((p) => p.type === lead.mainPhone!.type && p.number === lead.mainPhone!.number) : -1;
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, startDeleting] = useTransition();

  const remove = () =>
    startDeleting(async () => {
      const res = await deleteDeveloperLeadAction(lead.id).catch(() => null);
      if (!res?.ok) {
        toast.error(res?.error === "not_found" ? "This developer no longer exists." : "Couldn't delete. Try again.");
        return;
      }
      toast.success(`${lead.company} deleted permanently.`);
      router.push(ADMIN_ROUTES.developerLeads);
    });

  return (
    <AdminPage
      title={lead.company}
      description={[lead.contactPerson, lead.role, lead.area].filter(Boolean).join(" · ") || undefined}
      back={
        <Link href={ADMIN_ROUTES.developerLeads} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft aria-hidden className="size-4" />
          Developer calls
        </Link>
      }
      actions={
        <>
          <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={deleting} onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden className="size-4" />
            {deleting ? "Deleting…" : "Delete"}
          </Button>
          <Link href={ADMIN_ROUTES.editDeveloperLead(lead.id)} className={buttonVariants({ variant: "outline" })}>
            <Pencil aria-hidden className="size-4" />
            Edit
          </Link>
        </>
      }
    >
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${lead.company} permanently?`}
        description={`This removes the developer, all its numbers and details, and the whole call history (${lead.callLog.length} call${lead.callLog.length === 1 ? "" : "s"}). It can't be undone. Use it for GDPR deletion requests; to stop calling someone, set the status to “Do not call” instead.`}
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => {
          setConfirmDelete(false);
          remove();
        }}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-6">
          <PanelCard className="p-5">
            <h2 className="mb-3 font-semibold">Numbers</h2>
            {lead.phones.length === 0 ? (
              <p className="text-sm text-destructive">No number yet. Add one with Edit.</p>
            ) : (
              <ul className="grid gap-3">
                {lead.phones.map((p, i) => (
                  <li key={`${p.number}-${i}`} className="flex items-start justify-between gap-3">
                    <PhoneLink phone={p} />
                    {i === mainIndex && <span className="shrink-0 text-xs text-muted-foreground">Call first</span>}
                  </li>
                ))}
              </ul>
            )}
          </PanelCard>

          <PanelCard className="p-5">
            <h2 className="mb-1 font-semibold">Details</h2>
            <dl className="divide-y">
              <Row label="Status">
                <LeadStatusBadge status={lead.status} />
              </Row>
              <Row label="Next call">
                <span className={due ? "font-medium text-warning" : undefined}>
                  <LocalTime iso={lead.nextCallAt} mode="dateTime" empty="Not set" />
                  {due && " · due"}
                </span>
              </Row>
              <Row label="Contact person">{lead.contactPerson || "—"}</Row>
              <Row label="Role">{lead.role || "—"}</Row>
              <Row label="Email">
                {lead.email ? (
                  <a href={`mailto:${lead.email}`} className="hover:underline">
                    {lead.email}
                  </a>
                ) : (
                  "—"
                )}
              </Row>
              <Row label="Website">
                {lead.website ? (
                  <a href={lead.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
                    {lead.website.replace(/^https?:\/\//, "")}
                    <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                ) : (
                  "—"
                )}
              </Row>
              <Row label="Area">{lead.area || "—"}</Row>
              <Row label="Source">{lead.source}</Row>
              <Row label="Added">
                <LocalTime iso={lead.createdAt} mode="date" />
              </Row>
            </dl>
            {lead.notes && (
              <div className="mt-3 border-t pt-3">
                <h3 className="mb-1 text-sm text-muted-foreground">Notes</h3>
                <p className="text-sm whitespace-pre-line">{lead.notes}</p>
              </div>
            )}
          </PanelCard>
        </div>

        <div className="grid content-start gap-6">
          <LogCallForm lead={lead} />

          <PanelCard className="p-5">
            <h2 className="mb-3 font-semibold">
              Call history <span className="text-sm font-normal text-muted-foreground">({lead.callLog.length})</span>
            </h2>
            {lead.callLog.length === 0 ? (
              <p className="text-sm text-muted-foreground">Never called.</p>
            ) : (
              <ol className="grid gap-4">
                {lead.callLog.map((c, i) => (
                  <li key={`${c.date}-${i}`} className="border-l-2 pl-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <LocalTime iso={c.date} mode="dateTime" className="font-medium" />
                      <LeadStatusBadge status={c.outcome} />
                    </div>
                    {c.numberUsed && <p className="mt-0.5 text-xs text-muted-foreground">Called {c.numberUsed}</p>}
                    {c.note && <p className="mt-1 text-sm whitespace-pre-line">{c.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </PanelCard>
        </div>
      </div>
    </AdminPage>
  );
}
