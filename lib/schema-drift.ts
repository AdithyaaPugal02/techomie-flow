/**
 * payments.customer_id comes from supabase/migrations/20261214000000_customer_payments.sql.
 * Until that migration has been run on a database, any query that reads the column fails
 * with `column p.customer_id does not exist`. Read paths use this to fall back to the
 * older project/quotation link so the Customers page still loads.
 */
export const CUSTOMER_PAYMENTS_MIGRATION = "20261214000000_customer_payments.sql";

export function isMissingPaymentsCustomerId(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /column\s+"?(?:\w+\.)?customer_id"?\s+does not exist/i.test(msg) || /no such column:\s*(?:\w+\.)?customer_id/i.test(msg);
}

export function warnMissingPaymentsCustomerId(where: string) {
  console.warn(`[${where}] payments.customer_id is missing; run supabase/migrations/${CUSTOMER_PAYMENTS_MIGRATION} on this database. Using project/quotation links instead.`);
}

/**
 * project_tasks.assigned_by comes from supabase/migrations/20261209000000_project_tasks_assigned_by.sql.
 * Without it, converting a quotation stopped part-way and no project could be opened.
 */
export const TASK_ASSIGNED_BY_MIGRATION = "20261209000000_project_tasks_assigned_by.sql";

export function isMissingTaskAssignedBy(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /column\s+"?(?:\w+\.)?assigned_by"?\s+(?:of relation "project_tasks"\s+)?does not exist/i.test(msg) || /no such column:\s*(?:\w+\.)?assigned_by/i.test(msg) || /has no column named assigned_by/i.test(msg);
}

export function warnMissingTaskAssignedBy(where: string) {
  console.warn(`[${where}] project_tasks.assigned_by is missing; run supabase/migrations/${TASK_ASSIGNED_BY_MIGRATION} on this database. "Assigned by" is not saved until then.`);
}
