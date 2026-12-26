import { isDuplicateProjectId, nextProjectNumber } from "../lib/project-number";
import { isMissingTaskAssignedBy } from "../lib/schema-drift";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("Assertion failed: " + msg);
}

console.log("=== Testing quotation to project conversion helpers ===");

const next = (...ids: string[]) => nextProjectNumber("PRJ-2026-", ids);
assert(next() === "PRJ-2026-001", "first project of the year");
assert(next("PRJ-2026-002") === "PRJ-2026-003", "after deleting 001, 002 must not be handed out again");
assert(next("PRJ-2026-009", "PRJ-2026-010") === "PRJ-2026-011", "numbers compare as numbers");
assert(next("PRJ-2026-999", "PRJ-2026-1000") === "PRJ-2026-1001", "past 999");
assert(next("PRJ-2026-OLD", "PRJ-2025-050") === "PRJ-2026-001", "other ids are ignored");

assert(isDuplicateProjectId(new Error('duplicate key value violates unique constraint "projects_pkey"')), "Postgres duplicate");
assert(isDuplicateProjectId(new Error("UNIQUE constraint failed: projects.id")), "SQLite duplicate");
assert(!isDuplicateProjectId(new Error('duplicate key value violates unique constraint "project_team_pkey"')), "other tables are not a project number clash");

assert(isMissingTaskAssignedBy(new Error('column "assigned_by" of relation "project_tasks" does not exist')), "Postgres insert");
assert(isMissingTaskAssignedBy(new Error("column t.assigned_by does not exist")), "Postgres select");
assert(isMissingTaskAssignedBy(new Error("table project_tasks has no column named assigned_by")), "SQLite insert");
assert(!isMissingTaskAssignedBy(new Error('column "title" of relation "project_tasks" does not exist')), "other columns still fail");

console.log("Project conversion tests passed");
