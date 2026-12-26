/** Next project number after the highest one in use, e.g. PRJ-2026-007. */
export function nextProjectNumber(prefix: string, ids: string[]): string {
  const highest = ids.reduce((max, id) => {
    const n = id.startsWith(prefix) ? Number(id.slice(prefix.length)) : NaN;
    return Number.isInteger(n) && n > max ? n : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}

/** True when an insert failed because the project number is already taken (Postgres or SQLite). */
export function isDuplicateProjectId(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /projects_pkey/i.test(msg) || /UNIQUE constraint failed: projects\.id/i.test(msg);
}
