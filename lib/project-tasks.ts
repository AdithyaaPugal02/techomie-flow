import { env } from "cloudflare:workers";
import { isMissingTaskAssignedBy, warnMissingTaskAssignedBy } from "./schema-drift";

type R = Record<string, any>;

/** Save a project task. Works without the assigned_by column until its migration has been run. */
export async function insertTask(task: R) {
  const insert = (row: R) => {
    const cols = Object.keys(row);
    return env.DB.prepare(`INSERT INTO project_tasks(${cols.join(",")})VALUES(${cols.map(() => "?").join(",")})`).bind(...Object.values(row)).run();
  };
  try {
    await insert(task);
  } catch (e) {
    if (!isMissingTaskAssignedBy(e)) throw e;
    warnMissingTaskAssignedBy("projects");
    const row = { ...task };
    delete row.assigned_by;
    await insert(row);
  }
}

/** Tasks of one project, with who does them and who assigned them. */
export async function projectTasks(projectId: string) {
  const query = (by: boolean) =>
    env.DB.prepare(
      `SELECT t.*,u.name assigned_name${by ? ",ab.name assigned_by_name" : ""} FROM project_tasks t LEFT JOIN users u ON u.id=t.assigned_to${by ? " LEFT JOIN users ab ON ab.id=t.assigned_by" : ""} WHERE t.project_id=? ORDER BY t.sort_order,t.due_at`,
    )
      .bind(projectId)
      .all<R>();
  try {
    return await query(true);
  } catch (e) {
    if (!isMissingTaskAssignedBy(e)) throw e;
    warnMissingTaskAssignedBy("projects");
    return query(false);
  }
}
