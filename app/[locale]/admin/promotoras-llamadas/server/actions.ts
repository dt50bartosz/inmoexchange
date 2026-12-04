// app/[locale]/admin/promotoras-llamadas/server/actions.ts
"use server";

import { fail, ok, zodFieldErrors, type ActionResult } from "@/lib/server/action-result";
import { requireAdmin } from "@/lib/server/admin/current-admin";
import { z } from "zod";
import { recordAdminEvent } from "@/lib/server/platform-events";
import {
  createDeveloperLead,
  deleteDeveloperLeads,
  importDeveloperLeads,
  setDeveloperLeadsStatus,
  updateDeveloperLead,
} from "@/lib/server/admin/developer-leads";
import { LEAD_IMPORT_MAX_ROWS, LEAD_STATUSES, developerLeadSchema, leadCsvRowSchema } from "@/lib/schemas/developer-leads";
import type { DeveloperLead, LeadDuplicate } from "@/types/developer-leads";

/*
 * Admin → Developer calls: add and edit a developer. Admin only (personal data); every action checks the admin
 * and validates its input again. "duplicate": a developer with one of these numbers or the same company name
 * exists already; the field errors "duplicate.<id>" name it.
 */

export async function createDeveloperLeadAction(input: unknown): Promise<ActionResult<{ id: string }, "validation_error" | "duplicate">> {
  await requireAdmin();
  const parsed = developerLeadSchema.safeParse(input);
  if (!parsed.success) return fail("validation_error", zodFieldErrors(parsed.error));
  return createDeveloperLead(parsed.data);
}

export async function updateDeveloperLeadAction(
  id: string,
  input: unknown
): Promise<ActionResult<DeveloperLead, "validation_error" | "duplicate" | "not_found">> {
  await requireAdmin();
  const parsed = developerLeadSchema.safeParse(input);
  if (!parsed.success) return fail("validation_error", zodFieldErrors(parsed.error));
  return updateDeveloperLead(id, parsed.data);
}

/** Ticked rows on the list (can be every developer). */
const bulkIds = z.array(z.string().min(1).max(40)).min(1).max(5000);

/**
 * List → ticked rows → Delete: removes them and their call history permanently. Admin → Activity gets one record
 * per developer, with the company name only (same as deleting one).
 */
export async function deleteDeveloperLeadsAction(ids: unknown): Promise<ActionResult<{ deleted: number }, "validation_error">> {
  const admin = await requireAdmin();
  const parsed = bulkIds.safeParse(ids);
  if (!parsed.success) return fail("validation_error");
  const companies = await deleteDeveloperLeads(parsed.data);
  await Promise.all(
    companies.map((company) => recordAdminEvent(admin, "lead_deleted", null, `Developer call contact “${company}” deleted permanently with its call history`))
  );
  return ok({ deleted: companies.length });
}

/** List → ticked rows → Change status (no call is logged). */
export async function setDeveloperLeadsStatusAction(ids: unknown, status: unknown): Promise<ActionResult<{ changed: number }, "validation_error">> {
  await requireAdmin();
  const parsed = z.object({ ids: bulkIds, status: z.enum(LEAD_STATUSES) }).safeParse({ ids, status });
  if (!parsed.success) return fail("validation_error");
  return ok({ changed: await setDeveloperLeadsStatus(parsed.data.ids, parsed.data.status) });
}

export type ImportReport = {
  imported: number;
  /** Rows matching an existing developer, or an earlier row of the same file. */
  skipped: { row: number; company: string; duplicateOf: LeadDuplicate }[];
  /** Rows that failed validation here (the preview should have caught them): field → message key. */
  invalid: { row: number; errors: Record<string, string> }[];
};

const importInput = z.object({
  /** CSV rows as objects keyed by the template columns; `row` = line number in the file (header = 1). */
  rows: z.array(z.object({ row: z.number().int().min(2), cells: z.record(z.string(), z.string()) })).min(1).max(LEAD_IMPORT_MAX_ROWS),
});

/**
 * CSV import: every row is validated again with the same rules as the preview. Valid rows that look like an existing
 * developer (same number or company name), or like an earlier row of the file, are skipped and reported.
 */
export async function importDeveloperLeadsAction(input: unknown): Promise<ActionResult<ImportReport, "validation_error">> {
  await requireAdmin();
  const parsed = importInput.safeParse(input);
  if (!parsed.success) return fail("validation_error");
  const valid: Parameters<typeof importDeveloperLeads>[0] = [];
  const invalid: ImportReport["invalid"] = [];
  for (const { row, cells } of parsed.data.rows) {
    const r = leadCsvRowSchema.safeParse(cells);
    if (r.success) valid.push({ row, values: r.data });
    else invalid.push({ row, errors: zodFieldErrors(r.error) });
  }
  const result = valid.length ? await importDeveloperLeads(valid) : { imported: 0, skipped: [] };
  return ok({ ...result, invalid });
}
