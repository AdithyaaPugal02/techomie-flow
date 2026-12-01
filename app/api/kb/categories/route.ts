import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET() {
  try {
    await requireUser();
    const rows = (await env.DB.prepare(`
      SELECT c.*,
             (SELECT COUNT(*) FROM kb_devices d WHERE d.category_id = c.id AND d.status != 'Archived') as device_count,
             (SELECT COUNT(*) FROM kb_installation_guides g WHERE g.device_category = c.name AND g.published = 1) as guide_count,
             (SELECT COUNT(*) FROM kb_troubleshooting_articles t WHERE t.device_category = c.name AND t.published = 1) as article_count
      FROM kb_device_categories c
      WHERE c.active = 1
      ORDER BY c.sort_order ASC, c.name ASC
    `).all<Row>()).results;

    return Response.json({ categories: rows });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load categories" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(["admin"]);
    const body = await req.json();
    const { name, description, icon, sort_order } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return Response.json({ error: "Category name is required" }, { status: 400 });
    }

    const trimmed = name.trim();
    const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const id = `cat-${slug || crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    const existing = await env.DB.prepare("SELECT id FROM kb_device_categories WHERE name = ? OR slug = ?").bind(trimmed, slug).first();
    if (existing) {
      return Response.json({ error: "A category with this name already exists" }, { status: 400 });
    }

    await env.DB.prepare(`
      INSERT INTO kb_device_categories (id, name, slug, description, icon, sort_order, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).bind(id, trimmed, slug, description || "", icon || "📦", Number(sort_order || 0), now, now).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'category', ?, 'created', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Created category "${trimmed}"`, now).run();

    return Response.json({ ok: true, id, name: trimmed, slug }, { status: 201 });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to create category" }, { status: 500 });
  }
}
