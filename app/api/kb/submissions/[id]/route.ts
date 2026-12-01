import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;

    const sub = await env.DB.prepare(`
      SELECT s.*,
             d.name as linked_device_name,
             d.image_url as linked_device_image
      FROM kb_submissions s
      LEFT JOIN kb_devices d ON d.id = s.device_id
      WHERE s.id = ?
    `).bind(id).first<Row>();

    if (!sub) {
      return Response.json({ error: "Submission not found" }, { status: 404 });
    }

    if (user.role !== "admin" && sub.employee_id !== user.id) {
      return Response.json({ error: "Access denied" }, { status: 403 });
    }

    return Response.json({ submission: sub });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to fetch submission" }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const body = await req.json();

    const existing = await env.DB.prepare("SELECT * FROM kb_submissions WHERE id = ?").bind(id).first<Row>();
    if (!existing) {
      return Response.json({ error: "Submission not found" }, { status: 404 });
    }

    const now = new Date().toISOString();
    const isAdmin = user.role === "admin";
    const isAuthor = existing.employee_id === user.id;

    if (!isAdmin && !isAuthor) {
      return Response.json({ error: "Access denied" }, { status: 403 });
    }

    // If author (non-admin), can only edit draft or requested changes
    if (!isAdmin && isAuthor && !["Draft", "Rejected"].includes(String(existing.status))) {
      return Response.json({ error: "Submitted reports under review cannot be modified directly" }, { status: 400 });
    }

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
      status, // Admin action: Under Review | Approved | Rejected | Published | Submitted
      admin_notes,
      rejection_reason,
      publish_as_article // boolean
    } = body;

    let targetStatus = status || existing.status;
    let publishedArticleId = existing.published_article_id;

    // Handle Admin Publish Action
    if (isAdmin && (publish_as_article || targetStatus === "Published")) {
      targetStatus = "Published";

      // Create new official troubleshooting article if not already created
      if (!publishedArticleId) {
        const articleId = `tb-${crypto.randomUUID().slice(0, 8)}`;
        const artTitle = title?.trim() || String(existing.title);
        const artCategory = device_category || String(existing.device_category);
        const artModel = device_model?.trim() || String(existing.device_model);
        const artSymptoms = symptoms?.trim() || String(existing.symptoms);
        const artCauses = possible_cause?.trim() || String(existing.possible_cause || "");
        const artSteps = troubleshooting_steps?.trim() || String(existing.troubleshooting_steps || "");
        const artSolution = final_solution?.trim() || String(existing.final_solution);

        await env.DB.prepare(`
          INSERT INTO kb_troubleshooting_articles (
            id, device_id, device_category, device_model, title, symptoms, possible_causes,
            diagnostic_procedure, solution, required_tools, severity, error_codes, tags,
            published, views, helpful_count, not_helpful_count, submission_id, created_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Medium', 'FIELD_VERIFIED', 'employee-solution, verified', 1, 0, 0, 0, ?, ?, ?, ?)
        `).bind(
          articleId,
          device_id || existing.device_id || null,
          artCategory,
          artModel,
          artTitle,
          artSymptoms,
          artCauses,
          artSteps,
          artSolution,
          tools_materials || existing.tools_materials || null,
          id,
          user.id,
          now,
          now
        ).run();

        publishedArticleId = articleId;

        await env.DB.prepare(`
          INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
          VALUES (?, 'troubleshooting_article', ?, 'published_from_submission', ?, ?, ?, ?)
        `).bind(crypto.randomUUID(), articleId, user.id, user.name, `Published official troubleshooting article from submission "${artTitle}"`, now).run();
      }
    }

    const mediaStr = Array.isArray(media_urls) ? JSON.stringify(media_urls) : (typeof media_urls === "string" ? media_urls : existing.media_urls);

    await env.DB.prepare(`
      UPDATE kb_submissions
      SET title = ?,
          device_category = ?,
          device_model = ?,
          device_id = ?,
          project_customer_ref = ?,
          problem_description = ?,
          symptoms = ?,
          possible_cause = ?,
          troubleshooting_steps = ?,
          final_solution = ?,
          tools_materials = ?,
          media_urls = ?,
          additional_notes = ?,
          status = ?,
          admin_notes = ?,
          rejection_reason = ?,
          reviewed_by = ?,
          reviewed_at = ?,
          published_article_id = ?,
          updated_at = ?
      WHERE id = ?
    `).bind(
      title?.trim() || existing.title,
      device_category || existing.device_category,
      device_model?.trim() || existing.device_model,
      device_id !== undefined ? device_id : existing.device_id,
      project_customer_ref !== undefined ? project_customer_ref : existing.project_customer_ref,
      problem_description?.trim() || existing.problem_description,
      symptoms?.trim() || existing.symptoms,
      possible_cause !== undefined ? possible_cause : existing.possible_cause,
      troubleshooting_steps !== undefined ? troubleshooting_steps : existing.troubleshooting_steps,
      final_solution?.trim() || existing.final_solution,
      tools_materials !== undefined ? tools_materials : existing.tools_materials,
      mediaStr,
      additional_notes !== undefined ? additional_notes : existing.additional_notes,
      targetStatus,
      isAdmin ? (admin_notes !== undefined ? admin_notes : existing.admin_notes) : existing.admin_notes,
      isAdmin ? (rejection_reason !== undefined ? rejection_reason : existing.rejection_reason) : existing.rejection_reason,
      isAdmin ? user.id : existing.reviewed_by,
      isAdmin ? now : existing.reviewed_at,
      publishedArticleId || null,
      now,
      id
    ).run();

    await env.DB.prepare(`
      INSERT INTO kb_audit_logs (id, entity_type, entity_id, action, user_id, user_name, details, created_at)
      VALUES (?, 'submission', ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      id,
      `status_${String(targetStatus).toLowerCase()}`,
      user.id,
      user.name,
      `${user.name} updated submission status to "${targetStatus}"`,
      now
    ).run();

    return Response.json({ ok: true, status: targetStatus, published_article_id: publishedArticleId });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to update submission" }, { status: 500 });
  }
}
