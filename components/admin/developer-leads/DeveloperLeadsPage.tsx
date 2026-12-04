"use client";

import { useMemo, useState, useTransition } from "react";
import { Pencil, PhoneCall, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Link, useRouter } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/switch";
import { deleteDeveloperLeadsAction, setDeveloperLeadsStatusAction } from "@/app/[locale]/admin/promotoras-llamadas/server/actions";
import ConfirmDialog from "../ui/ConfirmDialog";
import LogCallForm from "./LogCallForm";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import SimpleSelect from "@/components/panel/SimpleSelect";
import Pagination from "@/components/properties/list/Pagination";
import LocalTime from "@/components/developers/LocalTime";
import { ADMIN_PAGE_SIZE, ADMIN_ROUTES } from "@/lib/constants/admin";
import { CLOSED_LEAD_STATUSES, LEAD_STATUSES, type LeadStatus } from "@/lib/schemas/developer-leads";
import type { DeveloperLead } from "@/types/developer-leads";
import AdminPage from "../ui/AdminPage";
import { LEAD_STATUS_LABELS, LeadStatusBadge, PhoneLink } from "./lead-ui";

type Row = DeveloperLead & { due: boolean };

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const digits = (s: string) => s.replace(/\D/g, "");

/** Quick filters: one at a time, like tabs. */
const QUICK = [
  { value: "all", label: "Everyone" },
  { value: "due", label: "Due today" },
  { value: "never", label: "Never called" },
] as const;
type Quick = (typeof QUICK)[number]["value"];

/** Rows arrive in call order (lib/server/admin/developer-leads.ts sortForCalling); filters keep that order. */
export default function DeveloperLeadsPage({ leads }: { leads: Row[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [area, setArea] = useState("all");
  const [quick, setQuick] = useState<Quick>("all");
  const [showClosed, setShowClosed] = useState(false);
  const [page, setPage] = useState(1);
  const router = useRouter();
  /** Ticked rows (ids). Kept across filters and pages; rows deleted meanwhile drop out via selectedRows. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<LeadStatus | "">("");
  /** "Called" dialog for this developer. */
  const [calling, setCalling] = useState<Row | null>(null);
  /** Developers waiting for the delete confirmation (one row or the ticked rows). */
  const [toDelete, setToDelete] = useState<Row[] | null>(null);
  const [busy, startBusy] = useTransition();

  const selectedRows = useMemo(() => leads.filter((l) => selected.has(l.id)), [leads, selected]);
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const remove = (targets: Row[]) =>
    startBusy(async () => {
      const res = await deleteDeveloperLeadsAction(targets.map((t) => t.id)).catch(() => null);
      if (!res?.ok) {
        toast.error("Couldn't delete. Try again.");
        return;
      }
      toast.success(targets.length === 1 ? `${targets[0].company} deleted permanently.` : `${res.data.deleted} developers deleted permanently.`);
      setSelected((s) => {
        const next = new Set(s);
        for (const t of targets) next.delete(t.id);
        return next;
      });
      router.refresh();
    });

  const applyStatus = () =>
    startBusy(async () => {
      if (!bulkStatus || !selectedRows.length) return;
      const res = await setDeveloperLeadsStatusAction(
        selectedRows.map((r) => r.id),
        bulkStatus
      ).catch(() => null);
      if (!res?.ok) {
        toast.error("Couldn't change the status. Try again.");
        return;
      }
      toast.success(`${res.data.changed} developer${res.data.changed === 1 ? "" : "s"} set to “${LEAD_STATUS_LABELS[bulkStatus]}”.`);
      setBulkStatus("");
      setSelected(new Set());
      router.refresh();
    });

  const areas = useMemo(() => [...new Set(leads.map((l) => l.area.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [leads]);
  const counts = useMemo(
    () => ({
      due: leads.filter((l) => l.due).length,
      never: leads.filter((l) => !l.lastCallAt && !CLOSED_LEAD_STATUSES.includes(l.status) && l.status !== "joined").length,
      closed: leads.filter((l) => CLOSED_LEAD_STATUSES.includes(l.status)).length,
    }),
    [leads]
  );

  const rows = useMemo(() => {
    const q = normalize(query.trim());
    const qDigits = digits(query);
    return leads.filter((l) => {
      // Not interested / do not call: hidden unless switched on, or picked in the status filter
      if (!showClosed && status === "all" && CLOSED_LEAD_STATUSES.includes(l.status)) return false;
      if (status !== "all" && l.status !== status) return false;
      if (area !== "all" && l.area.trim() !== area) return false;
      if (quick === "due" && !l.due) return false;
      if (quick === "never" && l.lastCallAt) return false;
      if (q) {
        const inText = normalize(`${l.company} ${l.contactPerson} ${l.role} ${l.email} ${l.area}`).includes(q);
        const inPhones = qDigits.length >= 3 && l.phones.some((p) => digits(p.number).includes(qDigits));
        if (!inText && !inPhones) return false;
      }
      return true;
    });
  }, [leads, query, status, area, quick, showClosed]);

  const pageCount = Math.max(1, Math.ceil(rows.length / ADMIN_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = rows.slice((current - 1) * ADMIN_PAGE_SIZE, current * ADMIN_PAGE_SIZE);
  // The header box ticks every row matching the filters (all pages), not only this page
  const allTicked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const someTicked = !allTicked && rows.some((r) => selected.has(r.id));
  const tickAll = (on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      for (const r of rows) {
        if (on) next.add(r.id);
        else next.delete(r.id);
      }
      return next;
    });
  const callsIn = (list: Row[]) => list.reduce((n, l) => n + l.callLog.length, 0);
  const reset = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };

  return (
    <AdminPage
      title="Developer calls"
      description="Property developers to call and invite to Colabora MLS: who to call next, on which number, and every call made."
      actions={
        <>
          <Link href={ADMIN_ROUTES.importDeveloperLeads} className={buttonVariants({ variant: "outline" })}>
            <Upload aria-hidden className="size-4" />
            Import CSV
          </Link>
          <Link href={ADMIN_ROUTES.newDeveloperLead} className={buttonVariants()}>
            <Plus aria-hidden className="size-4" />
            Add developer
          </Link>
        </>
      }
    >
      <div role="tablist" aria-label="Quick filter" className="mb-4 flex flex-wrap gap-2">
        {QUICK.map((f) => {
          const n = f.value === "due" ? counts.due : f.value === "never" ? counts.never : null;
          const active = quick === f.value;
          return (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => reset(setQuick)(f.value)}
              className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-foreground/30"
              }`}
            >
              {f.label}
              {n !== null && <span className={`ml-1.5 tabular-nums ${active ? "" : f.value === "due" && n > 0 ? "font-semibold text-warning" : "text-muted-foreground"}`}>{n}</span>}
            </button>
          );
        })}
      </div>

      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={query} onChange={(e) => reset(setQuery)(e.target.value)} placeholder="Company, person, phone, email or area" aria-label="Search developers" className="pl-8" />
        </div>
        <SimpleSelect
          aria-label="Status"
          value={status}
          onChange={reset(setStatus)}
          options={[{ value: "all", label: "All statuses" }, ...LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_LABELS[s] }))]}
        />
        <SimpleSelect aria-label="Area" value={area} onChange={reset(setArea)} options={[{ value: "all", label: "All areas" }, ...areas.map((a) => ({ value: a, label: a }))]} />
        <label className="flex items-center gap-2 text-sm whitespace-nowrap">
          <Switch checked={showClosed} onCheckedChange={(on) => reset(setShowClosed)(on)} />
          Show not interested / do not call ({counts.closed})
        </label>
      </div>

      <p className="mb-2 text-sm text-muted-foreground" aria-live="polite">
        {rows.length} {rows.length === 1 ? "developer" : "developers"} · in call order
      </p>

      {selectedRows.length > 0 && (
        <div role="region" aria-label="Ticked developers" className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-card p-3 shadow-sm">
          <span className="mr-1 text-sm font-medium tabular-nums">{selectedRows.length} ticked</span>
          {!allTicked && rows.length > selectedRows.length && (
            <Button type="button" variant="link" size="sm" className="px-1" onClick={() => tickAll(true)}>
              Tick all {rows.length} matching
            </Button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="w-48">
              <SimpleSelect
                aria-label="New status for the ticked developers"
                value={bulkStatus || "__pick__"}
                onChange={(v) => setBulkStatus(v === "__pick__" ? "" : (v as LeadStatus))}
                options={[{ value: "__pick__", label: "Change status to…" }, ...LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_LABELS[s] }))]}
              />
            </div>
            <Button type="button" variant="outline" size="sm" disabled={busy || !bulkStatus} onClick={applyStatus}>
              Apply
            </Button>
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => setToDelete(selectedRows)}>
              <Trash2 aria-hidden className="size-4" />
              Delete {selectedRows.length}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setSelected(new Set())}>
              <X aria-hidden className="size-4" />
              Clear
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table className="min-w-[1150px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label={allTicked ? "Untick all developers" : `Tick all ${rows.length} developers matching the filters`}
                  checked={allTicked}
                  indeterminate={someTicked}
                  disabled={rows.length === 0}
                  onCheckedChange={() => tickAll(!allTicked)}
                />
              </TableHead>
              <TableHead>Company</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Main phone</TableHead>
              <TableHead>Area</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last call</TableHead>
              <TableHead>Next call</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9}className="py-12 text-center text-muted-foreground">
                  {leads.length === 0 ? (
                    <>
                      No developers yet.{" "}
                      <Link href={ADMIN_ROUTES.newDeveloperLead} className="font-medium text-foreground underline">
                        Add one
                      </Link>{" "}
                      or{" "}
                      <Link href={ADMIN_ROUTES.importDeveloperLeads} className="font-medium text-foreground underline">
                        import a CSV
                      </Link>
                      .
                    </>
                  ) : (
                    "No developers match these filters."
                  )}
                </TableCell>
              </TableRow>
            ) : (
              visible.map((l) => (
                <TableRow key={l.id} data-state={selected.has(l.id) ? "selected" : undefined} className={l.due ? "bg-warning/5" : undefined}>
                  <TableCell>
                    <Checkbox aria-label={`Tick ${l.company}`} checked={selected.has(l.id)} onCheckedChange={(on) => toggle(l.id, Boolean(on))} />
                  </TableCell>
                  <TableCell className="max-w-[240px]">
                    <Link href={ADMIN_ROUTES.developerLead(l.id)} className="block truncate font-medium hover:underline">
                      {l.company}
                    </Link>
                    {l.email && <span className="block truncate text-xs text-muted-foreground">{l.email}</span>}
                  </TableCell>
                  <TableCell className="max-w-[200px]">
                    <p className="truncate">{l.contactPerson || "—"}</p>
                    {l.role && <p className="truncate text-xs text-muted-foreground">{l.role}</p>}
                  </TableCell>
                  <TableCell>{l.mainPhone ? <PhoneLink phone={l.mainPhone} /> : <span className="text-sm text-destructive">No number</span>}</TableCell>
                  <TableCell className="max-w-[160px] truncate text-muted-foreground">{l.area || "—"}</TableCell>
                  <TableCell>
                    <LeadStatusBadge status={l.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    <LocalTime iso={l.lastCallAt} mode="date" empty="Never" />
                  </TableCell>
                  <TableCell className={`whitespace-nowrap ${l.due ? "font-medium text-warning" : "text-muted-foreground"}`}>
                    <LocalTime iso={l.nextCallAt} mode="dateTime" />
                    {l.due && <span className="block text-xs">Due</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button type="button" variant="outline" size="sm" onClick={() => setCalling(l)} aria-label={`Log a call to ${l.company}`}>
                        <PhoneCall aria-hidden className="size-4" />
                        Called
                      </Button>
                      <Link
                        href={ADMIN_ROUTES.editDeveloperLead(l.id)}
                        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        aria-label={`Edit ${l.company}`}
                        title="Edit"
                      >
                        <Pencil aria-hidden className="size-4" />
                      </Link>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => setToDelete([l])}
                        aria-label={`Delete ${l.company}`}
                        title="Delete"
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <div className="mt-4">
        <Pagination page={current} pageCount={pageCount} onChange={setPage} />
      </div>

      <Dialog open={calling !== null} onOpenChange={(o) => !o && setCalling(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Called {calling?.company}</DialogTitle>
            <DialogDescription>The outcome becomes the status; a callback date puts them back in the call order on that day.</DialogDescription>
          </DialogHeader>
          {calling && <LogCallForm key={calling.id} lead={calling} variant="plain" onLogged={() => setCalling(null)} />}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={toDelete?.length === 1 ? `Delete ${toDelete[0].company} permanently?` : `Delete ${toDelete?.length ?? 0} developers permanently?`}
        description={
          toDelete
            ? `This removes ${toDelete.length === 1 ? "the developer" : "these developers"}, all numbers and details, and the whole call history (${callsIn(toDelete)} call${callsIn(toDelete) === 1 ? "" : "s"}). It can't be undone. To stop calling someone, set the status to “Do not call” instead.`
            : ""
        }
        confirmLabel={toDelete && toDelete.length > 1 ? `Delete ${toDelete.length} permanently` : "Delete permanently"}
        destructive
        onConfirm={() => {
          const targets = toDelete;
          setToDelete(null);
          if (targets?.length) remove(targets);
        }}
      />
    </AdminPage>
  );
}
