import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const mineOnly = url.searchParams.get("mine") === "true";

    let query = `
      SELECT s.*,
             d.name as linked_device_name,
             d.image_url as linked_device_image
      FROM kb_submissions s
      LEFT JOIN kb_devices d ON d.id = s.device_id
      WHERE 1=1
    `;
    const params: string[] = [];

    // Non-admin can only see their own submissions
    if (user.role !== "admin" || mineOnly) {
      query += " AND s.employee_id = ?";
      params.push(user.id);
    }

    if (status && status !== "All") {
      query += " AND s.status = ?";
      params.push(status);
    }

    query += " ORDER BY s.created_at DESC";

    const stmt = env.DB.prepare(query);
    const rows = (await (params.length ? stmt.bind(...params) : stmt).all<Row>()).results;

    return Response.json({ submissions: rows });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load submissions" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();

    const {
      title,
      device_category,
      device_model,
      device_id,
      project_customer_ref,
      problem_description,
      symptoms,
      possible_cause,
      troubleshooting_steps,
      final_solution,
      tools_materials,
      media_urls,
      additional_notes,
      is_draft
    } = body;

    if (!title?.trim() || !device_category || !device_model?.trim() || !problem_description?.trim() || !final_solution?.trim()) {
      return Response.json({ error: "Title, category, model, description, and solution are required" }, { status: 400 });
    }

    const id = `sub-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const status = is_draft ? "Draft" : "Submitted";

    const mediaStr = Array.isArray(media_urls) ? JSON.stringify(media_urls) : (typeof media_urls === "string" ? media_urls : "[]");

    await env.DB.prepare(`
      INSERT INTO kb_submissions (
        id, employee_id, employee_name, title, device_category, device_model,
        device_id, project_customer_ref, problem_description, symptoms, possible_cause,
        troubleshooting_steps, final_solution, tools_materials, media_urls,
        additional_notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id,
      user.id,
      user.name,
      title.trim(),
      device_category,
      device_model.trim(),
      device_id || null,
      project_customer_ref?.trim() || null,
      problem_description.trim(),
      symptoms?.trim() || "",
      possible_cause?.trim() || null,
      troubleshooting_steps?.trim() || null,
      final_solution.trim(),
      tools_materials?.trim() || null,
      mediaStr,
      additional_notes?.trim() || null,
      status,
      now,
      now
    ).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'submission', ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      id,
      status === "Draft" ? "draft_saved" : "submitted",
      user.id,
      user.name,
      `Employee ${user.name} ${status === "Draft" ? "saved draft" : "submitted problem"} "${title.trim()}"`,
      now
    ).run();

    return Response.json({ ok: true, id, status }, { status: 201 });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to submit problem" }, { status: 500 });
  }
}
