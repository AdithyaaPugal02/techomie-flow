import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await params;

    const guide = await env.DB.prepare(`
      SELECT g.*,
             d.name as device_name,
             d.image_url as device_image,
             d.model_number as device_model_number,
             d.manufacturer as device_manufacturer,
             d.specifications as device_specifications,
             d.safety_precautions as device_safety_precautions,
             d.pdf_manual_url as device_pdf_manual_url,
             d.wiring_diagram_url as device_wiring_diagram_url
      FROM kb_installation_guides g
      LEFT JOIN kb_devices d ON d.id = g.device_id
      WHERE g.id = ?
    `).bind(id).first<Row>();

    if (!guide) {
      return Response.json({ error: "Installation guide not found" }, { status: 404 });
    }

    // Fetch ordered steps
    const steps = (await env.DB.prepare(`
      SELECT *
      FROM kb_installation_steps
      WHERE guide_id = ?
      ORDER BY sort_order ASC, step_number ASC
    `).bind(id).all<Row>()).results;

    // Fetch version history
    const versions = (await env.DB.prepare(`
      SELECT v.*, u.name as changed_by_name
      FROM kb_guide_versions v
      LEFT JOIN users u ON u.id = v.changed_by
      WHERE v.guide_id = ?
      ORDER BY v.version_number DESC
    `).bind(id).all<Row>()).results;

    // Fetch related troubleshooting articles
    const troubleshooting = (await env.DB.prepare(`
      SELECT t.*
      FROM kb_troubleshooting_articles t
      WHERE t.device_id = ? OR t.device_model = ? OR t.device_category = ?
      ORDER BY t.views DESC, t.created_at DESC
      LIMIT 8
    `).bind(String(guide.device_id || ""), String(guide.device_model || ""), String(guide.device_category || "")).all<Row>()).results;

    return Response.json({
      guide,
      steps,
      versions,
      troubleshooting
    });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to fetch guide details" }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(["admin"]);
    const { id } = await params;
    const body = await req.json();

    const existing = await env.DB.prepare("SELECT * FROM kb_installation_guides WHERE id = ?").bind(id).first<Row>();
    if (!existing) {
      return Response.json({ error: "Installation guide not found" }, { status: 404 });
    }

    const {
      device_id,
      device_category,
      device_model,
      title,
      estimated_time_minutes,
      required_tools,
      required_materials,
      prerequisites,
      safety_precautions,
      wiring_diagram_url,
      configuration_instructions,
      app_pairing_procedure,
      common_mistakes,
      handover_procedure,
      testing_checklist,
      change_summary,
      steps
    } = body;

    const now = new Date().toISOString();
    const newVersion = Number(existing.version || 1) + 1;

    const toolsStr = Array.isArray(required_tools) ? JSON.stringify(required_tools) : (typeof required_tools === "string" ? required_tools : existing.required_tools);
    const matsStr = Array.isArray(required_materials) ? JSON.stringify(required_materials) : (typeof required_materials === "string" ? required_materials : existing.required_materials);
    const checkStr = Array.isArray(testing_checklist) ? JSON.stringify(testing_checklist) : (typeof testing_checklist === "string" ? testing_checklist : existing.testing_checklist);

    await env.DB.prepare(`
      UPDATE kb_installation_guides
      SET device_id = ?,
          device_category = ?,
          device_model = ?,
          title = ?,
          estimated_time_minutes = ?,
          required_tools = ?,
          required_materials = ?,
          prerequisites = ?,
          safety_precautions = ?,
          wiring_diagram_url = ?,
          configuration_instructions = ?,
          app_pairing_procedure = ?,
          common_mistakes = ?,
          handover_procedure = ?,
          testing_checklist = ?,
          version = ?,
          updated_at = ?
      WHERE id = ?
    `).bind(
      device_id !== undefined ? device_id : existing.device_id,
      device_category || existing.device_category,
      device_model || existing.device_model,
      title?.trim() || existing.title,
      estimated_time_minutes ? Number(estimated_time_minutes) : existing.estimated_time_minutes,
      toolsStr,
      matsStr,
      prerequisites !== undefined ? prerequisites : existing.prerequisites,
      safety_precautions !== undefined ? safety_precautions : existing.safety_precautions,
      wiring_diagram_url !== undefined ? wiring_diagram_url : existing.wiring_diagram_url,
      configuration_instructions !== undefined ? configuration_instructions : existing.configuration_instructions,
      app_pairing_procedure !== undefined ? app_pairing_procedure : existing.app_pairing_procedure,
      common_mistakes !== undefined ? common_mistakes : existing.common_mistakes,
      handover_procedure !== undefined ? handover_procedure : existing.handover_procedure,
      checkStr,
      newVersion,
      now,
      id
    ).run();

    // Replace steps if provided
    if (Array.isArray(steps)) {
      await env.DB.prepare("DELETE FROM kb_installation_steps WHERE guide_id = ?").bind(id).run();
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        const stepId = `step-${id}-${i + 1}`;
        await env.DB.prepare(`
          INSERT INTO kb_installation_steps (
            id, guide_id, step_number, title, instructions, image_url, video_url,
            important_notes, warning_message, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          stepId,
          id,
          s.step_number || (i + 1),
          s.title || `Step ${i + 1}`,
          s.instructions || "",
          s.image_url || null,
          s.video_url || null,
          s.important_notes || null,
          s.warning_message || null,
          i * 10
        ).run();
      }
    }

    // Save version history snapshot
    await env.DB.prepare(`
      INSERT INTO kb_guide_versions (id, guide_id, version_number, title, content_snapshot, changed_by, change_summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      id,
      newVersion,
      title?.trim() || existing.title,
      JSON.stringify(body),
      user.id,
      change_summary || `Updated to version ${newVersion}`,
      now
    ).run();

    // Log audit
    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'installation_guide', ?, 'updated', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Updated guide "${title || existing.title}" to v${newVersion}`, now).run();

    return Response.json({ ok: true, version: newVersion });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to update guide" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(["admin"]);
    const { id } = await params;

    const existing = await env.DB.prepare("SELECT title FROM kb_installation_guides WHERE id = ?").bind(id).first<{ title: string }>();
    if (!existing) {
      return Response.json({ error: "Guide not found" }, { status: 404 });
    }

    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE kb_installation_guides SET published = 0, updated_at = ? WHERE id = ?").bind(now, id).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'installation_guide', ?, 'archived', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Archived installation guide "${existing.title}"`, now).run();

    return Response.json({ ok: true });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to archive guide" }, { status: 500 });
  }
}
