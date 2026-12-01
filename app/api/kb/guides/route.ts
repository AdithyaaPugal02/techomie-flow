import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request) {
  try {
    await requireUser();
    const url = new URL(req.url);
    const category = url.searchParams.get("category");
    const deviceId = url.searchParams.get("device_id");
    const search = url.searchParams.get("search")?.toLowerCase().trim() || "";

    let query = `
      SELECT g.*,
             d.name as device_name,
             d.image_url as device_image,
             d.model_number as device_model_number,
             (SELECT COUNT(*) FROM kb_installation_steps s WHERE s.guide_id = g.id) as step_count
      FROM kb_installation_guides g
      LEFT JOIN kb_devices d ON d.id = g.device_id
      WHERE g.published = 1
    `;
    const params: string[] = [];

    if (category && category !== "All") {
      query += " AND g.device_category = ?";
      params.push(category);
    }
    if (deviceId) {
      query += " AND g.device_id = ?";
      params.push(deviceId);
    }
    if (search) {
      query += " AND (LOWER(g.title) LIKE ? OR LOWER(g.device_model) LIKE ? OR LOWER(g.device_category) LIKE ? OR LOWER(d.name) LIKE ?)";
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    query += " ORDER BY g.created_at DESC";

    const stmt = env.DB.prepare(query);
    const rows = (await (params.length ? stmt.bind(...params) : stmt).all<Row>()).results;

    return Response.json({ guides: rows });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load guides" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(["admin"]);
    const body = await req.json();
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
      steps
    } = body;

    if (!title?.trim() || !device_category || !device_model?.trim()) {
      return Response.json({ error: "Guide title, category, and device model are required" }, { status: 400 });
    }

    const id = `guide-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    const toolsStr = Array.isArray(required_tools) ? JSON.stringify(required_tools) : (typeof required_tools === "string" ? required_tools : "[]");
    const matsStr = Array.isArray(required_materials) ? JSON.stringify(required_materials) : (typeof required_materials === "string" ? required_materials : "[]");
    const checkStr = Array.isArray(testing_checklist) ? JSON.stringify(testing_checklist) : (typeof testing_checklist === "string" ? testing_checklist : "[]");

    await env.DB.prepare(`
      INSERT INTO kb_installation_guides (
        id, device_id, device_category, device_model, title, estimated_time_minutes,
        required_tools, required_materials, prerequisites, safety_precautions,
        wiring_diagram_url, configuration_instructions, app_pairing_procedure,
        common_mistakes, handover_procedure, testing_checklist, version, published,
        created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
    `).bind(
      id,
      device_id || null,
      device_category,
      device_model.trim(),
      title.trim(),
      Number(estimated_time_minutes || 30),
      toolsStr,
      matsStr,
      prerequisites || null,
      safety_precautions || null,
      wiring_diagram_url || null,
      configuration_instructions || null,
      app_pairing_procedure || null,
      common_mistakes || null,
      handover_procedure || null,
      checkStr,
      user.id,
      now,
      now
    ).run();

    // Insert steps if provided
    if (Array.isArray(steps) && steps.length > 0) {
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

    // Save initial version snapshot
    await env.DB.prepare(`
      INSERT INTO kb_guide_versions (id, guide_id, version_number, title, content_snapshot, changed_by, change_summary, created_at)
      VALUES (?, ?, 1, ?, ?, ?, 'Initial guide publication', ?)
    `).bind(
      crypto.randomUUID(),
      id,
      title.trim(),
      JSON.stringify(body),
      user.id,
      now
    ).run();

    // Log audit
    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'installation_guide', ?, 'created', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Published installation guide "${title.trim()}"`, now).run();

    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to create installation guide" }, { status: 500 });
  }
}
