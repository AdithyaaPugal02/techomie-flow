import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request) {
  try {
    await requireUser();
    const url = new URL(req.url);
    const category = url.searchParams.get("category");
    const severity = url.searchParams.get("severity");
    const deviceId = url.searchParams.get("device_id");
    const search = url.searchParams.get("search")?.toLowerCase().trim() || "";

    let query = `
      SELECT t.*,
             d.name as device_name,
             d.image_url as device_image,
             d.model_number as device_model_number,
             (SELECT g.id FROM kb_installation_guides g WHERE (g.device_id = t.device_id OR g.device_model = t.device_model) AND g.published = 1 LIMIT 1) as guide_id
      FROM kb_troubleshooting_articles t
      LEFT JOIN kb_devices d ON d.id = t.device_id
      WHERE t.published = 1
    `;
    const params: string[] = [];

    if (category && category !== "All") {
      query += " AND t.device_category = ?";
      params.push(category);
    }
    if (severity && severity !== "All") {
      query += " AND t.severity = ?";
      params.push(severity);
    }
    if (deviceId) {
      query += " AND t.device_id = ?";
      params.push(deviceId);
    }
    if (search) {
      query += ` AND (
        LOWER(t.title) LIKE ?
        OR LOWER(t.device_model) LIKE ?
        OR LOWER(t.device_category) LIKE ?
        OR LOWER(t.symptoms) LIKE ?
        OR LOWER(t.possible_causes) LIKE ?
        OR LOWER(t.solution) LIKE ?
        OR LOWER(COALESCE(t.error_codes, '')) LIKE ?
        OR LOWER(COALESCE(t.tags, '')) LIKE ?
        OR LOWER(COALESCE(d.name, '')) LIKE ?
      )`;
      const pattern = `%${search}%`;
      for (let i = 0; i < 9; i++) params.push(pattern);
    }

    query += " ORDER BY t.helpful_count DESC, t.views DESC, t.created_at DESC";

    const stmt = env.DB.prepare(query);
    const rows = (await (params.length ? stmt.bind(...params) : stmt).all<Row>()).results;

    return Response.json({ articles: rows });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load troubleshooting articles" }, { status: 500 });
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
      symptoms,
      possible_causes,
      diagnostic_procedure,
      solution,
      required_tools,
      precautions,
      reference_image_url,
      escalation_instructions,
      severity,
      error_codes,
      tags,
      submission_id
    } = body;

    if (!title?.trim() || !device_category || !symptoms?.trim() || !solution?.trim()) {
      return Response.json({ error: "Title, category, symptoms, and solution are required" }, { status: 400 });
    }

    const id = `tb-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO kb_troubleshooting_articles (
        id, device_id, device_category, device_model, title, symptoms, possible_causes,
        diagnostic_procedure, solution, required_tools, precautions, reference_image_url,
        escalation_instructions, severity, error_codes, tags, published, views, helpful_count,
        not_helpful_count, submission_id, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, 0, ?, ?, ?, ?)
    `).bind(
      id,
      device_id || null,
      device_category,
      device_model?.trim() || "General",
      title.trim(),
      symptoms.trim(),
      possible_causes?.trim() || "",
      diagnostic_procedure?.trim() || "",
      solution.trim(),
      required_tools || null,
      precautions || null,
      reference_image_url || null,
      escalation_instructions || null,
      severity || "Medium",
      error_codes || null,
      tags || null,
      submission_id || null,
      user.id,
      now,
      now
    ).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'troubleshooting_article', ?, 'created', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Created troubleshooting article "${title.trim()}"`, now).run();

    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to create troubleshooting article" }, { status: 500 });
  }
}
