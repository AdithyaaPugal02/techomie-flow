import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await params;

    // Increment views
    await env.DB.prepare("UPDATE kb_troubleshooting_articles SET views = views + 1 WHERE id = ?").bind(id).run();

    const article = await env.DB.prepare(`
      SELECT t.*,
             d.name as device_name,
             d.image_url as device_image,
             d.manufacturer as device_manufacturer,
             d.wiring_diagram_url as device_wiring_diagram_url,
             (SELECT g.id FROM kb_installation_guides g WHERE (g.device_id = t.device_id OR g.device_model = t.device_model) AND g.published = 1 LIMIT 1) as guide_id,
             (SELECT g.title FROM kb_installation_guides g WHERE (g.device_id = t.device_id OR g.device_model = t.device_model) AND g.published = 1 LIMIT 1) as guide_title
      FROM kb_troubleshooting_articles t
      LEFT JOIN kb_devices d ON d.id = t.device_id
      WHERE t.id = ?
    `).bind(id).first<Row>();

    if (!article) {
      return Response.json({ error: "Troubleshooting article not found" }, { status: 404 });
    }

    // Fetch related articles
    const related = (await env.DB.prepare(`
      SELECT t.id, t.title, t.device_category, t.device_model, t.severity, t.views, t.helpful_count
      FROM kb_troubleshooting_articles t
      WHERE t.id != ? AND (t.device_category = ? OR t.device_model = ?) AND t.published = 1
      ORDER BY t.views DESC
      LIMIT 6
    `).bind(id, String(article.device_category || ""), String(article.device_model || "")).all<Row>()).results;

    return Response.json({ article, related });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load article" }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(["admin"]);
    const { id } = await params;
    const body = await req.json();

    const existing = await env.DB.prepare("SELECT * FROM kb_troubleshooting_articles WHERE id = ?").bind(id).first<Row>();
    if (!existing) {
      return Response.json({ error: "Article not found" }, { status: 404 });
    }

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
      tags
    } = body;

    const now = new Date().toISOString();

    await env.DB.prepare(`
      UPDATE kb_troubleshooting_articles
      SET device_id = ?,
          device_category = ?,
          device_model = ?,
          title = ?,
          symptoms = ?,
          possible_causes = ?,
          diagnostic_procedure = ?,
          solution = ?,
          required_tools = ?,
          precautions = ?,
          reference_image_url = ?,
          escalation_instructions = ?,
          severity = ?,
          error_codes = ?,
          tags = ?,
          updated_at = ?
      WHERE id = ?
    `).bind(
      device_id !== undefined ? device_id : existing.device_id,
      device_category || existing.device_category,
      device_model || existing.device_model,
      title?.trim() || existing.title,
      symptoms?.trim() || existing.symptoms,
      possible_causes !== undefined ? possible_causes : existing.possible_causes,
      diagnostic_procedure !== undefined ? diagnostic_procedure : existing.diagnostic_procedure,
      solution?.trim() || existing.solution,
      required_tools !== undefined ? required_tools : existing.required_tools,
      precautions !== undefined ? precautions : existing.precautions,
      reference_image_url !== undefined ? reference_image_url : existing.reference_image_url,
      escalation_instructions !== undefined ? escalation_instructions : existing.escalation_instructions,
      severity || existing.severity,
      error_codes !== undefined ? error_codes : existing.error_codes,
      tags !== undefined ? tags : existing.tags,
      now,
      id
    ).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'troubleshooting_article', ?, 'updated', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Updated troubleshooting article "${title || existing.title}"`, now).run();

    return Response.json({ ok: true, id });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to update article" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(["admin"]);
    const { id } = await params;

    const existing = await env.DB.prepare("SELECT title FROM kb_troubleshooting_articles WHERE id = ?").bind(id).first<{ title: string }>();
    if (!existing) {
      return Response.json({ error: "Article not found" }, { status: 404 });
    }

    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE kb_troubleshooting_articles SET published = 0, updated_at = ? WHERE id = ?").bind(now, id).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'troubleshooting_article', ?, 'archived', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Archived troubleshooting article "${existing.title}"`, now).run();

    return Response.json({ ok: true });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to archive article" }, { status: 500 });
  }
}
