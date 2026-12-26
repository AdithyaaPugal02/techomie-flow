import { env } from "cloudflare:workers";
import { requireUser } from "../../../../lib/auth";
import { cleanIcons, projectIconsKey, projectPanels, type ProjectSwitchIcons } from "../../../../lib/switch-panel-templates";
import { SWITCH_ICONS } from "../../../switch-icon-catalog";

// Icons to print on a project's switch panels. The panels come from the accepted
// quotation saved on the project; only the choices are stored, in the settings
// table under "project_switch_icons:<projectId>".

type R = Record<string, unknown>;
const STAFF = ["admin", "crm", "sales", "technician"];
const KNOWN = new Set(SWITCH_ICONS.map((i) => i.n));
const parse = (v: unknown): R => {
  try {
    return (typeof v === "string" ? JSON.parse(v) : v) || {};
  } catch {
    return {};
  }
};
const fail = (e: unknown, message: string) =>
  e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : message }, { status: 500 });

async function load(projectId: string) {
  const project = await env.DB.prepare("SELECT id, scope_snapshot FROM projects WHERE id = ?").bind(projectId).first<R>();
  if (!project) return null;
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(projectIconsKey(projectId)).first<R>();
  const value = parse(row?.value) as Partial<ProjectSwitchIcons>;
  const saved: ProjectSwitchIcons = { mode: value.mode === "custom" ? "custom" : "standard", icons: value.icons || {}, updatedAt: value.updatedAt };
  return { saved, ...projectPanels(parse(project.scope_snapshot)) };
}

export async function GET(req: Request) {
  try {
    await requireUser(STAFF);
    const found = await load(String(new URL(req.url).searchParams.get("projectId") || ""));
    if (!found) return Response.json({ error: "Project not found" }, { status: 404 });
    const { saved, panels, skipped } = found;
    return Response.json({
      mode: saved.mode,
      updatedAt: saved.updatedAt || null,
      skipped,
      panels: panels.map((p) => ({ ...p, icons: cleanIcons(p.template, saved.icons[p.ref], KNOWN) })),
    });
  } catch (e) {
    return fail(e, "Unable to load switch icons");
  }
}

/** Body: { projectId, mode?, icons?: { [panel ref]: { [key id]: icon number } } }. Only the panels sent are changed. */
export async function PATCH(req: Request) {
  try {
    const u = await requireUser(STAFF);
    const p = (await req.json()) as { projectId?: string; mode?: string; icons?: Record<string, unknown> };
    const projectId = String(p.projectId || "");
    const found = await load(projectId);
    if (!found) return Response.json({ error: "Project not found" }, { status: 404 });
    if (p.mode !== undefined && p.mode !== "standard" && p.mode !== "custom") return Response.json({ error: "Invalid icon option" }, { status: 400 });

    const now = new Date().toISOString();
    const next: ProjectSwitchIcons = { mode: (p.mode as ProjectSwitchIcons["mode"]) || found.saved.mode, icons: { ...found.saved.icons }, updatedAt: now };
    for (const panel of found.panels) {
      if (p.icons && Object.hasOwn(p.icons, panel.ref)) next.icons[panel.ref] = cleanIcons(panel.template, p.icons[panel.ref], KNOWN);
    }
    await env.DB.prepare(
      "INSERT INTO settings(key,value,updated_by,updated_at)VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at"
    )
      .bind(projectIconsKey(projectId), JSON.stringify(next), u.id, now)
      .run();
    if (next.mode !== found.saved.mode) {
      await env.DB.prepare("INSERT INTO activities(entity_type,entity_id,type,content,created_by,created_at)VALUES('project',?,?,?,?,?)")
        .bind(projectId, "Switch Icons", next.mode === "custom" ? "Customer chose customized switch icons" : "Switch icons set to standard", u.id, now)
        .run();
    }
    return Response.json({ ok: true, updatedAt: now });
  } catch (e) {
    return fail(e, "Unable to save switch icons");
  }
}
