import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request) {
  try {
    await requireUser();
    const url = new URL(req.url);
    const categoryId = url.searchParams.get("category_id");
    const categoryName = url.searchParams.get("category_name");
    const search = url.searchParams.get("search")?.toLowerCase().trim() || "";
    const status = url.searchParams.get("status") || "Active";

    let query = `
      SELECT d.*,
             c.icon as category_icon,
             (SELECT COUNT(*) FROM kb_installation_guides g WHERE g.device_id = d.id AND g.published = 1) as guide_count,
             (SELECT COUNT(*) FROM kb_troubleshooting_articles t WHERE t.device_id = d.id AND t.published = 1) as article_count
      FROM kb_devices d
      LEFT JOIN kb_device_categories c ON c.id = d.category_id
      WHERE 1=1
    `;
    const params: (string | number)[] = [];

    if (status !== "all") {
      query += " AND d.status = ?";
      params.push(status);
    }
    if (categoryId) {
      query += " AND d.category_id = ?";
      params.push(categoryId);
    }
    if (categoryName) {
      query += " AND (d.category_name = ? OR c.name = ?)";
      params.push(categoryName, categoryName);
    }
    if (search) {
      query += " AND (LOWER(d.name) LIKE ? OR LOWER(d.model_number) LIKE ? OR LOWER(d.manufacturer) LIKE ? OR LOWER(d.description) LIKE ?)";
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    query += " ORDER BY d.created_at DESC";

    const stmt = env.DB.prepare(query);
    const rows = (await (params.length ? stmt.bind(...params) : stmt).all<Row>()).results;

    return Response.json({ devices: rows });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load devices" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(["admin"]);
    const body = await req.json();
    const {
      name,
      model_number,
      category_id,
      category_name,
      manufacturer,
      image_url,
      description,
      specifications,
      safety_precautions,
      connection_details,
      pdf_manual_url,
      pdf_manual_name,
      wiring_diagram_url,
      wiring_diagram_name,
      status
    } = body;

    if (!name?.trim() || !model_number?.trim() || !category_id) {
      return Response.json({ error: "Device name, model number, and category are required" }, { status: 400 });
    }

    // Resolve category name if missing
    let catName = category_name;
    if (!catName) {
      const cat = await env.DB.prepare("SELECT name FROM kb_device_categories WHERE id = ?").bind(category_id).first<{ name: string }>();
      catName = cat?.name || "Other Devices";
    }

    const id = `dev-${crypto.randomUUID().slice(0, 8)}`;
    const qrData = `TECHOMIE-DEV-${model_number.trim().toUpperCase()}`;
    const now = new Date().toISOString();

    const specStr = typeof specifications === "object" ? JSON.stringify(specifications) : (specifications || "{}");

    await env.DB.prepare(`
      INSERT INTO kb_devices (
        id, category_id, category_name, name, model_number, manufacturer,
        image_url, description, specifications, safety_precautions, connection_details,
        pdf_manual_url, pdf_manual_name, wiring_diagram_url, wiring_diagram_name,
        qr_code_data, status, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id,
      category_id,
      catName,
      name.trim(),
      model_number.trim(),
      manufacturer?.trim() || "Techomie",
      image_url || null,
      description || null,
      specStr,
      safety_precautions || null,
      connection_details || null,
      pdf_manual_url || null,
      pdf_manual_name || null,
      wiring_diagram_url || null,
      wiring_diagram_name || null,
      qrData,
      status || "Active",
      user.id,
      now,
      now
    ).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'device', ?, 'created', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Added device "${name.trim()}" (${model_number.trim()})`, now).run();

    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to create device" }, { status: 500 });
  }
}
