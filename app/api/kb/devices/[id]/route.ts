import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await params;

    const device = await env.DB.prepare(`
      SELECT d.*, c.icon as category_icon
      FROM kb_devices d
      LEFT JOIN kb_device_categories c ON c.id = d.category_id
      WHERE d.id = ?
    `).bind(id).first<Row>();

    if (!device) {
      return Response.json({ error: "Device not found" }, { status: 404 });
    }

    // Fetch related installation guides
    const guides = (await env.DB.prepare(`
      SELECT g.*,
             (SELECT COUNT(*) FROM kb_installation_steps s WHERE s.guide_id = g.id) as step_count
      FROM kb_installation_guides g
      WHERE g.device_id = ? OR g.device_model = ?
      ORDER BY g.created_at DESC
    `).bind(id, String(device.model_number || "")).all<Row>()).results;

    // Fetch related troubleshooting articles
    const troubleshooting = (await env.DB.prepare(`
      SELECT t.*
      FROM kb_troubleshooting_articles t
      WHERE t.device_id = ? OR t.device_model = ?
      ORDER BY t.views DESC, t.created_at DESC
    `).bind(id, String(device.model_number || "")).all<Row>()).results;

    return Response.json({
      device,
      guides,
      troubleshooting
    });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to fetch device details" }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(["admin"]);
    const { id } = await params;
    const body = await req.json();

    const existing = await env.DB.prepare("SELECT * FROM kb_devices WHERE id = ?").bind(id).first<Row>();
    if (!existing) {
      return Response.json({ error: "Device not found" }, { status: 404 });
    }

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

    const now = new Date().toISOString();
    const specStr = typeof specifications === "object" ? JSON.stringify(specifications) : (specifications || existing.specifications);

    await env.DB.prepare(`
      UPDATE kb_devices
      SET name = ?,
          model_number = ?,
          category_id = ?,
          category_name = ?,
          manufacturer = ?,
          image_url = ?,
          description = ?,
          specifications = ?,
          safety_precautions = ?,
          connection_details = ?,
          pdf_manual_url = ?,
          pdf_manual_name = ?,
          wiring_diagram_url = ?,
          wiring_diagram_name = ?,
          status = ?,
          updated_at = ?
      WHERE id = ?
    `).bind(
      name?.trim() || existing.name,
      model_number?.trim() || existing.model_number,
      category_id || existing.category_id,
      category_name || existing.category_name,
      manufacturer?.trim() || existing.manufacturer,
      image_url !== undefined ? image_url : existing.image_url,
      description !== undefined ? description : existing.description,
      specStr,
      safety_precautions !== undefined ? safety_precautions : existing.safety_precautions,
      connection_details !== undefined ? connection_details : existing.connection_details,
      pdf_manual_url !== undefined ? pdf_manual_url : existing.pdf_manual_url,
      pdf_manual_name !== undefined ? pdf_manual_name : existing.pdf_manual_name,
      wiring_diagram_url !== undefined ? wiring_diagram_url : existing.wiring_diagram_url,
      wiring_diagram_name !== undefined ? wiring_diagram_name : existing.wiring_diagram_name,
      status || existing.status,
      now,
      id
    ).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'device', ?, 'updated', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Updated device specifications/info for "${name || existing.name}"`, now).run();

    return Response.json({ ok: true, id });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to update device" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(["admin"]);
    const { id } = await params;

    const existing = await env.DB.prepare("SELECT name FROM kb_devices WHERE id = ?").bind(id).first<{ name: string }>();
    if (!existing) {
      return Response.json({ error: "Device not found" }, { status: 404 });
    }

    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE kb_devices SET status = 'Archived', updated_at = ? WHERE id = ?").bind(now, id).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'device', ?, 'archived', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), id, user.id, user.name, `Archived device "${existing.name}"`, now).run();

    return Response.json({ ok: true });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to delete device" }, { status: 500 });
  }
}
